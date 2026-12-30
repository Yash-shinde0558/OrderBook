package com.aghaz.orderbook.trading.app;

import com.aghaz.orderbook.trading.domain.CancelReason;
import com.aghaz.orderbook.trading.domain.Side;
import com.aghaz.orderbook.trading.infra.entity.LimitOrderEntity;
import com.aghaz.orderbook.trading.infra.entity.OrderAuditLogEntity;
import com.aghaz.orderbook.trading.infra.repo.OrderAuditLogRepo;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;

@Service
public class OrderAuditService {

    private final OrderAuditLogRepo orderAuditLogRepo;

    public OrderAuditService(OrderAuditLogRepo orderAuditLogRepo) {
        this.orderAuditLogRepo = orderAuditLogRepo;
    }

    @Transactional
    public void recordPlaced(LimitOrderEntity order) {
        record(order, "PLACED", buildPlacedMessage(order));
    }

    @Transactional
    public void recordReplaced(LimitOrderEntity order, BigDecimal oldPrice, long oldQty) {
        String message = "Changed from %d at %s to %d at %s."
                .formatted(oldQty, formatPrice(oldPrice), order.getOriginalQty(), formatPrice(order.getLimitPrice()));
        record(order, "REPLACED", message);
    }

    @Transactional
    public void recordCancelled(LimitOrderEntity order) {
        record(order, "CANCELLED", "Cancelled by you.");
    }

    @Transactional
    public void recordRemainderCancelled(LimitOrderEntity order, long quantity) {
        String why = order.getCancelReason() == CancelReason.SELF_TRADE ? "the next order in line was your own" : "nobody was left to trade with";
        record(order, "CANCELLED", "The remaining %d cancelled: %s.".formatted(quantity, why));
    }

    public void recordFill(LimitOrderEntity order, long quantity, BigDecimal price) {
        String did = order.getSide() == Side.BUY ? "Bought" : "Sold", rest = order.getOpenQty() == 0 ? "Nothing is left." : order.getOpenQty() + " to go.";
        record(order, order.getStatus().name(), "%s %d at %s. %s".formatted(did, quantity, formatPrice(price), rest));
    }

    private void record(LimitOrderEntity order, String eventType, String message) {
        if (Wallets.isHouse(order.getTraderId())) return; // nobody will ever ask
        orderAuditLogRepo.save(new OrderAuditLogEntity(
                order.getId(),
                order.getTraderId(),
                eventType,
                message,
                Instant.now()
        ));
    }

    private String buildPlacedMessage(LimitOrderEntity order) {
        return "Placed: %s %d at %s.".formatted(order.getSide() == Side.BUY ? "buy" : "sell", order.getOriginalQty(), order.getLimitPrice() == null ? "the best price" : formatPrice(order.getLimitPrice()) + " or better");
    }

    private String formatPrice(BigDecimal value) {
        return value.setScale(Math.max(2, value.stripTrailingZeros().scale())).toPlainString();
    }
}