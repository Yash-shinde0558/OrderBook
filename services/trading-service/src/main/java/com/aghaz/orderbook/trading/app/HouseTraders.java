package com.aghaz.orderbook.trading.app;

import com.aghaz.orderbook.shared_contracts.exceptions.*;
import com.aghaz.orderbook.trading.domain.*;
import com.aghaz.orderbook.trading.dto.PlaceOrderRequest;
import com.aghaz.orderbook.trading.infra.entity.*;
import com.aghaz.orderbook.trading.infra.repo.*;
import java.math.*;
import java.time.*;
import java.util.*;
import org.slf4j.LoggerFactory;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Invented traders who keep the demo market alive. They use the same door as everybody else, so what visitors see is real matching.
 * They only work while somebody is watching: a page that is open says so every few seconds.
 */
@Component
@ConditionalOnBooleanProperty("app.house.enabled")
public class HouseTraders implements ApplicationRunner {
    private static final int PEOPLE = 12, FEWEST = 11, MOST = 19;
    private static final Duration PATIENCE = Duration.ofSeconds(40);

    private final InstrumentRepo instruments;
    private final LimitOrderRepo orders;
    private final OrderCommandService commands;
    private final Wallets wallets;
    private final JdbcClient jdbc;
    private final Clock clock = Clock.systemUTC();
    private final Random random = new Random();
    /** What the house believes a material is worth right now. */
    private final Map<String, Double> belief = new HashMap<>();
    private volatile Instant lastSeen = Instant.EPOCH;

    public HouseTraders(InstrumentRepo instruments, LimitOrderRepo orders, OrderCommandService commands, Wallets wallets, JdbcClient jdbc) {
        this.instruments = instruments;
        this.orders = orders;
        this.commands = commands;
        this.wallets = wallets;
        this.jdbc = jdbc;
    }

    /** Fills an empty market and lets it trade for a moment, so that the first visitor finds prices and a chart. */
    @Override
    public void run(ApplicationArguments args) {
        for (int i = 1; i <= PEOPLE; i++) wallets.open(-i);
        var all = instruments.findAll();
        if (orders.count() == 0) for (int i = 0; i < 420; i++) for (var instrument : all) act(instrument);
        LoggerFactory.getLogger(HouseTraders.class).info("The house is ready with {} orders.", orders.count());
    }

    public void somebodyIsWatching() {
        lastSeen = clock.instant();
    }

    @Scheduled(fixedDelay = 240, initialDelay = 3000)
    void work() {
        if (lastSeen.plus(PATIENCE).isBefore(clock.instant())) return;
        var all = instruments.findAll();
        act(all.get(random.nextInt(all.size())));
    }

    /** One small decision about one instrument. */
    void act(InstrumentEntity i) {
        if (i.isHalted()) return;
        double reference = i.getReferencePrice().doubleValue(), now = belief.getOrDefault(i.getSymbol(), reference);
        now += (reference - now) * .004 + reference * .0011 * random.nextGaussian();
        belief.put(i.getSymbol(), now);
        Side side = random.nextBoolean() ? Side.BUY : Side.SELL;
        List<LimitOrderEntity> waiting = orders.findResting(i.getSymbol(), side, null);
        try {
            if (waiting.size() > MOST) withdraw(waiting);
            else if (waiting.size() < FEWEST || random.nextInt(100) < 58) offer(i, side, now);
            else take(i, side);
        } catch (BusinessRuleException | NotFoundException e) {
            // Filled a moment ago, or the other side is empty. The next decision comes soon.
        }
    }

    private void offer(InstrumentEntity i, Side side, double worth) {
        double away = .0008 + Math.abs(random.nextGaussian()) * .0065;
        double price = worth * (side == Side.BUY ? 1 - away : 1 + away);
        commands.place(somebody(), new PlaceOrderRequest(i.getSymbol(), side, OrderType.LIMIT, onTick(i, price), size(24)));
    }

    private void take(InstrumentEntity i, Side side) {
        commands.place(somebody(), new PlaceOrderRequest(i.getSymbol(), side, OrderType.MARKET, null, size(14)));
    }

    private void withdraw(List<LimitOrderEntity> waiting) {
        waiting.stream().filter(o -> Wallets.isHouse(o.getTraderId())).findFirst().ifPresent(o -> commands.cancel(o.getTraderId(), o.getId()));
    }

    private long somebody() {
        return -1 - random.nextInt(PEOPLE);
    }

    private long size(int most) {
        return 5L * (1 + Math.min(random.nextInt(most), random.nextInt(most)));
    }

    private static BigDecimal onTick(InstrumentEntity i, double price) {
        return BigDecimal.valueOf(price).divide(i.getTickSize(), 0, RoundingMode.HALF_UP).multiply(i.getTickSize());
    }

    /** The house trades with itself all day. Those rows are forgotten after two hours; whatever a real trader took part in stays. */
    @Scheduled(fixedDelay = 600_000, initialDelay = 60_000)
    void forget() {
        jdbc.sql("delete from trade_fill where buy_trader_id < 0 and sell_trader_id < 0 and executed_at < now() - interval '2 hours'").update();
        jdbc.sql("""
            delete from limit_order o where o.trader_id < 0 and o.status not in ('NEW', 'PARTIALLY_FILLED') and o.updated_at < now() - interval '2 hours'
              and not exists (select 1 from trade_fill f where o.id in (f.buy_order_id, f.sell_order_id))""").update();
    }
}
