package com.aghaz.orderbook.trading.dto;

import com.aghaz.orderbook.trading.infra.entity.LimitOrderEntity;
import java.math.BigDecimal;
import java.time.Instant;

public record OrderResponse(
        Long id,
        String clientOrderId,
        long traderId,
        String instrument,
        String side,
        String orderType,
        BigDecimal limitPrice,
        long originalQty,
        long openQty,
        long filledQty,
        String status,
        String cancelReason,
        Instant createdAt,
        Instant updatedAt
) {
    public static OrderResponse of(LimitOrderEntity e) {
        return new OrderResponse(e.getId(), e.getClientOrderId(), e.getTraderId(), e.getInstrument(), e.getSide().name(), e.getOrderType().name(), e.getLimitPrice(),
                e.getOriginalQty(), e.getOpenQty(), e.filledQty(), e.getStatus().name(), e.getCancelReason() == null ? null : e.getCancelReason().name(), e.getCreatedAt(), e.getUpdatedAt());
    }
}
