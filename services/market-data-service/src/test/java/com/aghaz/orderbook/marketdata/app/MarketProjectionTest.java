package com.aghaz.orderbook.marketdata.app;

import static org.assertj.core.api.Assertions.assertThat;

import com.aghaz.orderbook.shared_contracts.messaging.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.ObjectMapper;

/** Events in, public market data out, against a real PostgreSQL. */
@SpringBootTest
@ActiveProfiles("test")
class MarketProjectionTest {
    static final Instant T0 = Instant.parse("2026-12-01T10:00:00Z");

    @Autowired MarketProjectionService projection;
    @Autowired MarketQueryService market;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper json;

    @BeforeEach
    void empty() {
        jdbc.execute("truncate order_book_row, trade_history restart identity");
    }

    OrderChangedEvent order(long id, String side, String price, long open, String status, long priority, int second) {
        return new OrderChangedEvent(UUID.randomUUID().toString(), id, 4711L, "CORK", side, "LIMIT", new BigDecimal(price), 100L, open, status, priority, T0, T0.plusSeconds(second));
    }

    void trade(int n, String price, long quantity) {
        projection.apply(new TradeExecutedEvent("t" + n, "CORK", 1L, 2L, new BigDecimal(price), quantity, "BUY", Instant.now().minusSeconds(1000 - n)));
    }

    @Test
    void putsTheBestPriceFirstOnBothSides() {
        projection.apply(order(1, "BUY", "83.90", 100, "NEW", 1, 1));
        projection.apply(order(2, "BUY", "83.95", 40, "PARTIALLY_FILLED", 2, 1));
        projection.apply(order(3, "SELL", "84.10", 100, "NEW", 3, 1));
        projection.apply(order(5, "SELL", "84.20", 100, "NEW", 5, 1));
        projection.apply(order(4, "SELL", "84.05", 0, "FILLED", 4, 1));
        var v = market.view(" cork ");
        assertThat(v.bids()).extracting("id").containsExactly(2L, 1L);
        assertThat(v.asks()).extracting("id").containsExactly(3L, 5L);
        assertThat(v.day().last()).isNull();
        assertThat(market.summaries()).singleElement().satisfies(m -> { assertThat(m.bid()).isEqualByComparingTo("83.95"); assertThat(m.ask()).isEqualByComparingTo("84.10"); });
    }

    @Test
    void followsTheQueueOfTheTradingServiceNotTheAgeOfTheOrders() {
        projection.apply(order(1, "BUY", "83.90", 100, "NEW", 9, 5));
        projection.apply(order(2, "BUY", "83.90", 100, "NEW", 2, 1));
        assertThat(market.view("CORK").bids()).extracting("id").containsExactly(2L, 1L);
    }

    @Test
    void aLateRepeatDoesNotUndoNewerNews() {
        var placed = order(1, "BUY", "83.90", 100, "NEW", 1, 1);
        projection.apply(placed);
        projection.apply(order(1, "BUY", "83.90", 0, "FILLED", 1, 2));
        projection.apply(placed);
        assertThat(market.view("CORK").bids()).isEmpty();
    }

    @Test
    void aTradeDeliveredTwiceIsShownOnce() {
        trade(1, "84.00", 5);
        trade(1, "84.00", 5);
        assertThat(market.view("CORK").trades()).singleElement().satisfies(t -> assertThat(t.takerSide()).isEqualTo("BUY"));
    }

    @Test
    void barsHoldAFixedNumberOfTradesAndFinishedOnesNeverChange() {
        String[] prices = {"10", "12", "9", "11", "20", "21", "19", "20", "30"};
        for (int i = 0; i < 8; i++) trade(i, prices[i], 5);
        var before = market.bars("CORK", 4, 10);
        trade(8, prices[8], 7);
        var after = market.bars("CORK", 4, 10);
        assertThat(after).hasSize(3);
        assertThat(after.subList(0, 2)).isEqualTo(before);
        assertThat(before.getFirst()).satisfies(b -> {
            assertThat(b.open()).isEqualByComparingTo("10"); assertThat(b.high()).isEqualByComparingTo("12"); assertThat(b.low()).isEqualByComparingTo("9"); assertThat(b.close()).isEqualByComparingTo("11"); assertThat(b.volume()).isEqualTo(20);
        });
        assertThat(after.getLast().volume()).isEqualTo(7);
        assertThat(market.view("CORK").day()).satisfies(d -> { assertThat(d.last()).isEqualByComparingTo("30"); assertThat(d.open()).isEqualByComparingTo("10"); assertThat(d.volume()).isEqualTo(47); });
    }

    @Test
    void neverSaysWhoPlacedAnOrder() {
        projection.apply(order(1, "BUY", "83.90", 100, "NEW", 1, 1));
        assertThat(json.writeValueAsString(market.view("CORK"))).doesNotContainIgnoringCase("trader").doesNotContain("4711");
    }
}
