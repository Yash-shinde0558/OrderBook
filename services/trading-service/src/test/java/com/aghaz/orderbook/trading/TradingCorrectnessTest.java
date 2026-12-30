package com.aghaz.orderbook.trading;

import static com.aghaz.orderbook.trading.domain.OrderStatus.*;
import static com.aghaz.orderbook.trading.domain.Side.*;
import static org.assertj.core.api.Assertions.assertThat;

import com.aghaz.orderbook.trading.app.OrderCommandService;
import com.aghaz.orderbook.trading.domain.*;
import com.aghaz.orderbook.trading.dto.*;
import com.aghaz.orderbook.trading.infra.entity.LimitOrderEntity;
import com.aghaz.orderbook.trading.infra.repo.*;
import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;

/** What a market must never get wrong, checked against a real PostgreSQL. */
@SpringBootTest
@ActiveProfiles("test")
class TradingCorrectnessTest {
    @Autowired OrderCommandService orders;
    @Autowired LimitOrderRepo repo;
    @Autowired TradeFillRepo fills;
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate tx;

    @BeforeEach
    void empty() {
        jdbc.execute("truncate order_audit_log, trade_fill, limit_order, outbox_event, wallet, wallet_opening restart identity cascade");
    }

    long limit(long trader, Side side, String price, long quantity) {
        return orders.place(trader, new PlaceOrderRequest("ACME", side, OrderType.LIMIT, new BigDecimal(price), quantity)).id();
    }

    LimitOrderEntity get(long id) {
        return repo.findById(id).orElseThrow();
    }

    /** The best bid must be below the best ask, or a trade was missed. */
    void assertNotCrossed() {
        var crossed = jdbc.queryForObject("""
            select count(*) from limit_order b join limit_order s on s.instrument = b.instrument and s.side = 'SELL' and s.status in ('NEW', 'PARTIALLY_FILLED')
            where b.side = 'BUY' and b.status in ('NEW', 'PARTIALLY_FILLED') and b.limit_price >= s.limit_price and b.trader_id <> s.trader_id""", Integer.class);
        assertThat(crossed).as("pairs of live orders that should have traded").isZero();
    }

    <T> List<T> together(List<Callable<T>> tasks) throws Exception {
        try (var pool = Executors.newFixedThreadPool(tasks.size())) {
            var start = new CountDownLatch(1);
            var running = tasks.stream().map(t -> pool.submit(() -> { start.await(); return t.call(); })).toList();
            start.countDown();
            var out = new ArrayList<T>();
            for (var r : running) out.add(r.get(20, TimeUnit.SECONDS));
            return out;
        }
    }

    @Test
    void theEarlierOrderAtAPriceIsServedFirstEvenAfterItWasPartlyFilled() {
        long first = limit(1, SELL, "10", 100), second = limit(2, SELL, "10", 100);
        limit(3, BUY, "10", 30);
        limit(3, BUY, "10", 70);
        assertThat(get(first).getStatus()).isEqualTo(FILLED);
        assertThat(get(second).getOpenQty()).isEqualTo(100);
    }

    @Test
    void aReplacedOrderTradesWhenItsNewPriceCrosses() {
        long ask = limit(1, SELL, "11", 50), bid = limit(2, BUY, "10", 50);
        orders.replace(2, bid, new ReplaceOrderRequest(new BigDecimal("12"), 50));
        assertThat(get(ask).getStatus()).isEqualTo(FILLED);
        assertThat(get(bid).getStatus()).isEqualTo(FILLED);
        assertThat(fills.findAll()).singleElement().satisfies(f -> assertThat(f.getPrice()).isEqualByComparingTo("11"));
        assertNotCrossed();
    }

    @Test
    void aReplacedOrderGoesToTheBackOfTheQueueAtItsNewPrice() {
        long mover = limit(1, SELL, "11", 10), waiting = limit(2, SELL, "10", 10);
        orders.replace(1, mover, new ReplaceOrderRequest(new BigDecimal("10"), 10));
        limit(3, BUY, "10", 10);
        assertThat(get(waiting).getStatus()).isEqualTo(FILLED);
        assertThat(get(mover).getOpenQty()).isEqualTo(10);
    }

    @Test
    void whatAMarketOrderCannotFillIsCancelledNotLeftOpen() {
        limit(1, SELL, "10", 30);
        var market = orders.place(2, new PlaceOrderRequest("ACME", BUY, OrderType.MARKET, null, 100));
        var saved = get(market.id());
        assertThat(saved.isLive()).isFalse();
        assertThat(saved.filledQty()).isEqualTo(30);
    }

    @Test
    void nobodyTradesWithThemselves() {
        limit(1, SELL, "10", 50);
        limit(1, BUY, "10", 50);
        assertThat(fills.findAll()).isEmpty();
    }

    @Test
    void manyBuyersAtOnceNeverBuyMoreThanThereIs() throws Exception {
        long ask = limit(1, SELL, "10", 100);
        var tasks = new ArrayList<Callable<Long>>();
        for (int i = 0; i < 12; i++) {
            long trader = 10 + i;
            tasks.add(() -> limit(trader, BUY, "10", 30));
        }
        assertThat(together(tasks)).hasSize(12);
        assertThat(get(ask).getStatus()).isEqualTo(FILLED);
        assertThat(jdbc.queryForObject("select sum(quantity) from trade_fill", Long.class)).isEqualTo(100);
        assertNotCrossed();
    }

    @RepeatedTest(5)
    void ordersThatArriveTogetherStillMeet() throws Exception {
        var tasks = new ArrayList<Callable<Long>>();
        for (int i = 0; i < 6; i++) {
            long buyer = 10 + i, seller = 20 + i;
            tasks.add(() -> limit(buyer, BUY, "10", 10));
            tasks.add(() -> limit(seller, SELL, "10", 10));
        }
        together(tasks);
        assertThat(jdbc.queryForObject("select coalesce(sum(quantity), 0) from trade_fill", Long.class)).isEqualTo(60);
        assertNotCrossed();
    }

    @Test
    void askingForLessKeepsThePlaceInTheQueue() {
        long first = limit(1, SELL, "10", 50);
        limit(2, SELL, "10", 50);
        orders.replace(1, first, new ReplaceOrderRequest(new BigDecimal("10"), 20));
        limit(3, BUY, "10", 20);
        assertThat(get(first).getStatus()).isEqualTo(FILLED);
    }

    @Test
    void aCancelledOrderRemembersWhatItFilled() {
        long ask = limit(1, SELL, "10", 100);
        limit(2, BUY, "10", 40);
        var cancelled = orders.cancel(1, ask);
        assertThat(cancelled.filledQty()).isEqualTo(40);
        assertThat(cancelled.openQty()).isZero();
        assertThat(cancelled.cancelReason()).isEqualTo("REQUESTED");
    }

    @Test
    void sendingTheSameOrderTwicePlacesItOnce() throws Exception {
        var request = new PlaceOrderRequest("ACME", BUY, OrderType.LIMIT, new BigDecimal("10"), 5, "retry-1");
        var ids = together(java.util.Collections.nCopies(6, () -> orders.place(1, request).id()));
        assertThat(ids).containsOnly(ids.getFirst());
        assertThat(repo.count()).isOne();
        assertThat(orders.place(2, request).id()).as("another trader may use the same id").isNotEqualTo(ids.getFirst());
    }

    @Test
    void aCancelAndAFillAtTheSameMomentAgree() throws Exception {
        for (int i = 0; i < 10; i++) {
            long ask = limit(1, SELL, "10", 10);
            together(List.of(() -> { try { return orders.cancel(1, ask).id(); } catch (com.aghaz.orderbook.shared_contracts.exceptions.BusinessRuleException filledFirst) { return ask; } }, () -> limit(2, BUY, "10", 10)));
            long traded = jdbc.queryForObject("select coalesce(sum(quantity), 0) from trade_fill where sell_order_id = ?", Long.class, ask);
            assertThat(get(ask).filledQty()).isEqualTo(traded);
            assertThat(get(ask).getStatus()).isEqualTo(traded == 10 ? FILLED : CANCELLED);
            empty();
        }
    }

    @Test
    void refusesWhatIsNotTradedOffTickOrHalted() {
        var refusal = org.assertj.core.api.Assertions.assertThatThrownBy(() -> orders.place(1, new PlaceOrderRequest("GOLD", BUY, OrderType.LIMIT, BigDecimal.TEN, 1)));
        refusal.hasMessage("GOLD is not traded here.");
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> limit(1, BUY, "10.005", 1)).hasMessage("Prices for ACME move in steps of 0.01.");
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> orders.place(1, new PlaceOrderRequest("ACME", BUY, OrderType.LIMIT, null, 1))).hasMessageContaining("Limit price is required");
        jdbc.update("update instrument set halted = true where symbol = 'ACME'");
        try {
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> limit(1, BUY, "10", 1)).hasMessage("Trading in ACME is halted.");
        } finally {
            jdbc.update("update instrument set halted = false where symbol = 'ACME'");
        }
        assertThat(orders.place(1, new PlaceOrderRequest(" acme ", BUY, OrderType.LIMIT, BigDecimal.TEN, 1)).instrument()).isEqualTo("ACME");
    }

    @Test
    void anEventExistsExactlyWhenItsChangeDoes() {
        tx.executeWithoutResult(s -> { limit(1, SELL, "10", 5); s.setRollbackOnly(); });
        assertThat(jdbc.queryForObject("select count(*) from outbox_event", Integer.class)).isZero();
        limit(1, SELL, "10", 5);
        limit(2, BUY, "10", 5);
        assertThat(jdbc.queryForList("select topic || ' ' || (payload::json ->> 'instrument') from outbox_event order by seq", String.class)).hasSize(4).filteredOn(t -> t.contains("trade")).hasSize(1);
    }

    @Nested
    class Money {
        BigDecimal of(long trader, String asset, String column) {
            return jdbc.queryForObject("select " + column + " from wallet where trader_id = ? and asset = ?", BigDecimal.class, trader, asset);
        }

        /** Trading moves things around. It never makes or loses any, and what is set aside is exactly what open orders may need. */
        void assertBooksBalance() {
            for (var asset : List.of("CASH", "ACME", "AAPL")) {
                var per = asset.equals("CASH") ? "50000" : "round(5000 / (select reference_price from instrument where symbol = '" + asset + "'))";
                assertThat(jdbc.queryForObject("select sum(available + reserved) - count(*) * " + per + " from wallet where asset = ?", BigDecimal.class, asset)).as(asset).isEqualByComparingTo("0");
            }
            assertThat(jdbc.queryForObject("""
                select count(*) from wallet w where w.reserved <> coalesce((select sum(case o.side when 'BUY' then o.limit_price else 1 end * o.open_qty) from limit_order o
                  where o.trader_id = w.trader_id and o.status in ('NEW', 'PARTIALLY_FILLED') and case o.side when 'BUY' then 'CASH' else o.instrument end = w.asset), 0)""", Integer.class)).as("wallets whose reserve does not match their orders").isZero();
        }

        @Test
        void aBetterPriceGoesBackToTheBuyer() {
            limit(1, SELL, "10", 100);
            limit(2, BUY, "12", 40);
            assertThat(of(2, "CASH", "available")).isEqualByComparingTo("49600");
            assertThat(of(2, "ACME", "available")).isEqualByComparingTo("540");
            assertThat(of(1, "CASH", "available")).isEqualByComparingTo("50400");
            assertThat(of(1, "ACME", "reserved")).isEqualByComparingTo("60");
            assertBooksBalance();
        }

        @Test
        void nobodySpendsWhatTheyDoNotHave() {
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> limit(1, BUY, "100", 501)).hasMessage("This needs 50100 and 50000 is free.");
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> limit(1, SELL, "10", 501)).hasMessage("This sells 501 and you have 500 free.");
            limit(1, BUY, "100", 300);
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> limit(1, BUY, "100", 300)).as("the first order already holds the money").hasMessage("This needs 30000 and 20000 is free.");
            assertThat(repo.count()).as("a refused order leaves nothing behind").isOne();
            assertBooksBalance();
        }

        @Test
        void aMarketOrderThatCostsTooMuchIsUndoneCompletely() {
            for (int i = 0; i < 6; i++) limit(10 + i, SELL, "200", 100);
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> orders.place(1, new PlaceOrderRequest("ACME", BUY, OrderType.MARKET, null, 600))).hasMessageStartingWith("This needs 120000");
            assertThat(fills.count()).isZero();
            assertBooksBalance();
        }

        @Test
        void changingAndCancellingGiveBackTheRightAmount() {
            long id = limit(1, BUY, "10", 100);
            orders.replace(1, id, new ReplaceOrderRequest(new BigDecimal("8"), 50));
            assertThat(of(1, "CASH", "reserved")).isEqualByComparingTo("400");
            assertBooksBalance();
            orders.cancel(1, id);
            assertThat(of(1, "CASH", "available")).isEqualByComparingTo("50000");
            limit(1, SELL, "10", 20);
            limit(1, BUY, "10", 5); // stopped before a trade with oneself
            orders.place(1, new PlaceOrderRequest("AAPL", SELL, OrderType.MARKET, null, 5)); // nobody buys
            assertBooksBalance();
        }

        /** The same people trade two instruments at once, buying and selling. Locks taken in a careless order would block each other here. */
        @Test
        void twoMarketsAndTheSameWalletsAtOnce() throws Exception {
            var random = new Random(3);
            var tasks = new ArrayList<Callable<Integer>>();
            for (int n = 0; n < 24; n++) {
                long seed = random.nextLong();
                tasks.add(() -> {
                    var r = new Random(seed);
                    int refused = 0;
                    for (int k = 0; k < 25; k++) {
                        boolean acme = r.nextBoolean();
                        var price = new BigDecimal(acme ? 9 + r.nextInt(3) : 99 + r.nextInt(3));
                        try {
                            var placed = orders.place(1 + r.nextInt(5), new PlaceOrderRequest(acme ? "ACME" : "AAPL", r.nextBoolean() ? BUY : SELL, r.nextInt(6) == 0 ? OrderType.MARKET : OrderType.LIMIT, price, 1 + r.nextInt(20)));
                            if (r.nextInt(4) == 0) orders.cancel(placed.traderId(), placed.id());
                        } catch (com.aghaz.orderbook.shared_contracts.exceptions.BusinessRuleException e) {
                            refused++;
                        }
                    }
                    return refused;
                });
            }
            together(tasks);
            assertThat(fills.count()).isGreaterThan(50);
            assertBooksBalance();
        }
    }
}
