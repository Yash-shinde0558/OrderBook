package com.aghaz.orderbook.trading.app;

import static org.assertj.core.api.Assertions.assertThat;

import com.aghaz.orderbook.trading.domain.*;
import com.aghaz.orderbook.trading.dto.PlaceOrderRequest;
import com.aghaz.orderbook.trading.infra.repo.*;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(properties = {"app.house.enabled=true", "spring.datasource.url=jdbc:tc:postgresql:18-alpine:///house?TC_DAEMON=true"})
@ActiveProfiles("test")
class HouseTradersTest {
    @Autowired HouseTraders house;
    @Autowired OrderCommandService orders;
    @Autowired InstrumentRepo instruments;
    @Autowired JdbcTemplate jdbc;

    long trades() {
        return jdbc.queryForObject("select count(*) from trade_fill", Long.class);
    }

    @Test
    void opensALivelyMarketAndRestsWhenNobodyWatches() {
        for (var i : instruments.findAll()) {
            var symbol = i.getSymbol();
            for (var side : Side.values()) assertThat(jdbc.queryForObject("select count(*) from limit_order where instrument = ? and side = ? and status in ('NEW', 'PARTIALLY_FILLED')", Integer.class, symbol, side.name())).as(symbol + side).isBetween(5, 24);
            assertThat(jdbc.queryForObject("select count(*) from trade_fill where instrument = ?", Integer.class, symbol)).as(symbol).isGreaterThan(40);
            double last = jdbc.queryForObject("select price from trade_fill where instrument = ? order by id desc limit 1", BigDecimal.class, symbol).doubleValue();
            assertThat(last / i.getReferencePrice().doubleValue()).as(symbol + " stays near what it is worth").isBetween(.8, 1.2);
        }
        long before = trades();
        for (int n = 0; n < 60; n++) house.work();
        assertThat(trades()).as("nobody watches").isEqualTo(before);
        house.somebodyIsWatching();
        for (int n = 0; n < 60; n++) house.work();
        assertThat(trades()).isGreaterThan(before);
    }

    @Test
    void forgetsItsOwnOldTradesAndKeepsAVisitorsHistory() {
        orders.place(7, new PlaceOrderRequest("CORK", Side.BUY, OrderType.MARKET, null, 5));
        jdbc.update("update trade_fill set executed_at = now() - interval '3 hours'");
        jdbc.update("update limit_order set updated_at = now() - interval '3 hours'");
        house.forget();
        assertThat(jdbc.queryForObject("select count(*) from trade_fill where buy_trader_id < 0 and sell_trader_id < 0", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from trade_fill where buy_trader_id = 7", Integer.class)).isPositive();
        assertThat(jdbc.queryForObject("select count(*) from limit_order where trader_id = 7", Integer.class)).isOne();
    }
}
