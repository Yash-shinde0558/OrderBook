package com.aghaz.orderbook.marketdata.app;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** What everybody may see. No field here says who placed an order. */
public final class Market {
    private Market() {}

    public record Order(long id, BigDecimal price, long open) {}
    public record Trade(long id, BigDecimal price, long quantity, long buyOrderId, long sellOrderId, String takerSide, Instant at) {}
    /** Prices of the last day, or null while nothing has been traded. */
    public record Day(BigDecimal last, BigDecimal open, BigDecimal high, BigDecimal low, long volume, long trades) {}
    /** One consistent look at one instrument: the best orders in the sequence they are served, and the latest trades, newest first. */
    public record View(String symbol, List<Order> bids, List<Order> asks, List<Trade> trades, Day day) {}
    public record Summary(String symbol, BigDecimal bid, BigDecimal ask, Day day, List<BigDecimal> line) {}
    /** A bar holds a fixed number of trades instead of a fixed time, so quiet hours leave no gaps. */
    public record Bar(long firstTrade, BigDecimal open, BigDecimal high, BigDecimal low, BigDecimal close, long volume, Instant from, Instant to) {}
}
