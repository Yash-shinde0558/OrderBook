package com.aghaz.orderbook.trading.app;

import com.aghaz.orderbook.shared_contracts.exceptions.BusinessRuleException;
import com.aghaz.orderbook.shared_contracts.exceptions.NotFoundException;
import com.aghaz.orderbook.shared_contracts.messaging.*;
import com.aghaz.orderbook.trading.domain.*;
import com.aghaz.orderbook.trading.dto.*;
import com.aghaz.orderbook.trading.infra.entity.*;
import com.aghaz.orderbook.trading.infra.repo.*;
import com.aghaz.orderbook.trading.messaging.TradingEventPublisher;
import java.math.BigDecimal;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Places, changes and cancels orders.
 *
 * Every method first locks the instrument. That one lock is what makes the rest simple: while a transaction holds it,
 * nobody else can add to, take from or read a half-changed version of the same book. Other instruments are not affected.
 */
@Service
public class OrderCommandService {
    private static final Logger log = LoggerFactory.getLogger(OrderCommandService.class);

    private final MatchingEngine matchingEngine = new MatchingEngine();
    private final InstrumentRepo instruments;
    private final LimitOrderRepo orders;
    private final TradeFillRepo fills;
    private final TradingEventPublisher events;
    private final OrderAuditService audit;
    private final Wallets wallets;

    public OrderCommandService(InstrumentRepo instruments, LimitOrderRepo orders, TradeFillRepo fills, TradingEventPublisher events, OrderAuditService audit, Wallets wallets) {
        this.wallets = wallets;
        this.instruments = instruments;
        this.orders = orders;
        this.fills = fills;
        this.events = events;
        this.audit = audit;
    }

    @Transactional
    public OrderResponse place(long traderId, PlaceOrderRequest request) {
        InstrumentEntity instrument = lock(request.instrument());
        if (request.clientOrderId() != null) {
            var sentBefore = orders.findByTraderIdAndClientOrderId(traderId, request.clientOrderId());
            if (sentBefore.isPresent()) return OrderResponse.of(sentBefore.get());
        }
        requireOpen(instrument);
        if (request.orderType() == OrderType.LIMIT) requirePrice(instrument, request.limitPrice());

        var order = LimitOrderEntity.place(traderId, instrument.getSymbol(), request.side(), request.orderType(),
                request.orderType() == OrderType.LIMIT ? request.limitPrice() : null, request.quantity(), request.clientOrderId());
        order.queueAt(orders.nextPriority());
        orders.save(order);
        audit.recordPlaced(order);
        wallets.open(traderId);
        match(order, setAside(order, new Wallets.Movements()));
        return OrderResponse.of(order);
    }

    @Transactional
    public OrderResponse replace(long traderId, long orderId, ReplaceOrderRequest request) {
        LimitOrderEntity order = lockOwned(traderId, orderId);
        InstrumentEntity instrument = instruments.findById(order.getInstrument()).orElseThrow();
        requireOpen(instrument);
        requirePrice(instrument, request.newLimitPrice());
        BigDecimal oldPrice = order.getLimitPrice();
        long oldQuantity = order.getOriginalQty();
        var movements = release(order, new Wallets.Movements());
        try {
            boolean moves = order.getLimitPrice() != null && order.losesPriority(request.newLimitPrice(), request.newQuantity());
            order.replace(request.newLimitPrice(), request.newQuantity());
            if (moves) order.queueAt(orders.nextPriority());
        } catch (IllegalStateException | IllegalArgumentException e) {
            throw new BusinessRuleException(e.getMessage());
        }
        audit.recordReplaced(order, oldPrice, oldQuantity);
        match(order, setAside(order, movements));
        return OrderResponse.of(order);
    }

    @Transactional
    public OrderResponse cancel(long traderId, long orderId) {
        LimitOrderEntity order = lockOwned(traderId, orderId);
        if (order.getStatus() == OrderStatus.CANCELLED) return OrderResponse.of(order);
        var movements = release(order, new Wallets.Movements());
        try {
            order.cancel();
        } catch (IllegalStateException e) {
            throw new BusinessRuleException(e.getMessage());
        }
        wallets.apply(movements, traderId);
        audit.recordCancelled(order);
        publish(order);
        return OrderResponse.of(order);
    }

    /** Lets the order trade with what rests on the other side, and decides what happens to the rest of it. */
    private void match(LimitOrderEntity order, Wallets.Movements movements) {
        if (!order.isLive()) {
            wallets.apply(movements, order.getTraderId());
            publish(order);
            return;
        }
        var resting = orders.findResting(order.getInstrument(), order.getSide().opposite(), order.getLimitPrice());
        Map<Long, LimitOrderEntity> byId = resting.stream().collect(Collectors.toMap(LimitOrderEntity::getId, Function.identity()));
        var book = new OrderBook(order.getInstrument());
        resting.forEach(r -> book.addResting(toDomain(r)));
        BookOrder incoming = toDomain(order);

        var touched = new LinkedHashSet<LimitOrderEntity>();
        for (TradeFill fill : matchingEngine.match(book, incoming)) {
            LimitOrderEntity other = byId.get(order.getSide() == Side.BUY ? fill.sellOrderId() : fill.buyOrderId());
            order.applyFill(fill.quantity());
            other.applyFill(fill.quantity());
            touched.add(other);
            settle(order.getSide() == Side.BUY ? order : other, order.getSide() == Side.BUY ? other : order, fill, movements);
            var trade = fills.save(new TradeFillEntity(fill.instrument(), fill.buyOrderId(), fill.sellOrderId(), fill.buyTraderId(), fill.sellTraderId(), fill.price(), fill.quantity(), fill.executedAt()));
            audit.recordFill(order, fill.quantity(), fill.price());
            audit.recordFill(other, fill.quantity(), fill.price());
            events.tradeExecuted(new TradeExecutedEvent(UUID.randomUUID().toString(), trade.getInstrument(), trade.getBuyOrderId(), trade.getSellOrderId(), trade.getPrice(), trade.getQuantity(), order.getSide().name(), trade.getExecutedAt()));
        }
        if (incoming.stoppedBeforeSelfTrade()) cancelRemainder(order, CancelReason.SELF_TRADE, movements);
        else if (order.isLive() && order.getOrderType() == OrderType.MARKET) cancelRemainder(order, CancelReason.NO_LIQUIDITY, movements);
        wallets.apply(movements, order.getTraderId());

        touched.forEach(this::publish);
        publish(order);
        log.info("Matched order. orderId={}, instrument={}, side={}, status={}, counterparties={}", order.getId(), order.getInstrument(), order.getSide(), order.getStatus(), touched.size());
    }

    /** A buyer sets cash aside, a seller the material. A market buyer pays as it goes, because the price is not known before. */
    private static Wallets.Movements setAside(LimitOrderEntity o, Wallets.Movements m) {
        return m.setAside(o.getTraderId(), assetOf(o), heldFor(o));
    }

    private static Wallets.Movements release(LimitOrderEntity o, Wallets.Movements m) {
        return m.setAside(o.getTraderId(), assetOf(o), heldFor(o).negate());
    }

    private static String assetOf(LimitOrderEntity o) {
        return o.getSide() == Side.BUY ? Wallets.CASH : o.getInstrument();
    }

    private static BigDecimal heldFor(LimitOrderEntity o) {
        var open = BigDecimal.valueOf(o.getOpenQty());
        return o.getSide() == Side.SELL ? open : o.getOrderType() == OrderType.MARKET ? BigDecimal.ZERO : o.getLimitPrice().multiply(open);
    }

    private static void settle(LimitOrderEntity buy, LimitOrderEntity sell, TradeFill fill, Wallets.Movements m) {
        BigDecimal quantity = BigDecimal.valueOf(fill.quantity()), paid = fill.price().multiply(quantity);
        BigDecimal held = buy.getOrderType() == OrderType.MARKET ? BigDecimal.ZERO : buy.getLimitPrice().multiply(quantity);
        m.add(buy.getTraderId(), Wallets.CASH, held.subtract(paid), held.negate()); // a better price than the limit comes back
        m.add(buy.getTraderId(), fill.instrument(), quantity, BigDecimal.ZERO);
        m.add(sell.getTraderId(), fill.instrument(), BigDecimal.ZERO, quantity.negate());
        m.add(sell.getTraderId(), Wallets.CASH, paid, BigDecimal.ZERO);
    }

    private void cancelRemainder(LimitOrderEntity order, CancelReason reason, Wallets.Movements movements) {
        release(order, movements);
        long quantity = order.getOpenQty();
        order.cancel(reason);
        audit.recordRemainderCancelled(order, quantity);
    }

    private InstrumentEntity lock(String symbol) {
        String key = symbol == null ? "" : symbol.trim().toUpperCase(Locale.ROOT);
        return instruments.lock(key).orElseThrow(() -> new BusinessRuleException("%s is not traded here.".formatted(key.isEmpty() ? "This instrument" : key)));
    }

    /** The order is read only after the lock is held, so its quantities cannot change underneath. */
    private LimitOrderEntity lockOwned(long traderId, long orderId) {
        String instrument = orders.findInstrument(orderId, traderId).orElseThrow(() -> new NotFoundException("Order not found."));
        instruments.lock(instrument);
        return orders.findByIdAndTraderId(orderId, traderId).orElseThrow(() -> new NotFoundException("Order not found."));
    }

    private static void requireOpen(InstrumentEntity instrument) {
        if (instrument.isHalted()) throw new BusinessRuleException("Trading in %s is halted.".formatted(instrument.getSymbol()));
    }

    private static void requirePrice(InstrumentEntity instrument, BigDecimal price) {
        if (price == null || price.signum() <= 0) throw new BusinessRuleException("Limit price is required and must be positive for LIMIT orders.");
        if (!instrument.isOnTick(price)) throw new BusinessRuleException("Prices for %s move in steps of %s.".formatted(instrument.getSymbol(), instrument.getTickSize().stripTrailingZeros().toPlainString()));
    }

    private static BookOrder toDomain(LimitOrderEntity e) {
        var intent = e.getOrderType() == OrderType.MARKET ? new PriceIntent.Market() : new PriceIntent.Limit(e.getLimitPrice());
        var order = new BookOrder(e.getId(), e.getTraderId(), e.getInstrument(), e.getSide(), intent, e.getOriginalQty(), e.getCreatedAt());
        order.applyFill(e.filledQty());
        return order;
    }

    private void publish(LimitOrderEntity e) {
        events.orderChanged(new OrderChangedEvent(UUID.randomUUID().toString(), e.getId(), e.getTraderId(), e.getInstrument(), e.getSide().name(), e.getOrderType().name(), e.getLimitPrice(),
                e.getOriginalQty(), e.getOpenQty(), e.getStatus().name(), e.getPriority(), e.getCreatedAt(), e.getUpdatedAt()));
    }
}
