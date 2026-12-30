package com.aghaz.orderbook.trading.dto;

import com.aghaz.orderbook.trading.domain.OrderType;
import com.aghaz.orderbook.trading.domain.Side;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;

public record PlaceOrderRequest(
        @NotBlank String instrument,
        @NotNull Side side,
        @NotNull OrderType orderType,
        @DecimalMin(value = "0.000001", inclusive = true) BigDecimal limitPrice,
        @Min(1) @Max(1_000_000) long quantity,
        /** Chosen by the client. Sending the same one again returns the first order instead of placing a second. */
        @Size(max = 64) String clientOrderId
) {
    public PlaceOrderRequest(String instrument, Side side, OrderType orderType, BigDecimal limitPrice, long quantity) {
        this(instrument, side, orderType, limitPrice, quantity, null);
    }
}