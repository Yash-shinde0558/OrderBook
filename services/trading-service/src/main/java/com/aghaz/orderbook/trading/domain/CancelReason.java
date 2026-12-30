package com.aghaz.orderbook.trading.domain;

public enum CancelReason {
    /** The trader asked for it. */
    REQUESTED,
    /** A market order takes what is there; the rest is not kept. */
    NO_LIQUIDITY,
    /** The next order in line belonged to the same trader. */
    SELF_TRADE
}
