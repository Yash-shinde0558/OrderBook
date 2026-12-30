package com.aghaz.orderbook.marketdata.app;

import com.aghaz.orderbook.marketdata.app.Market.*;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ) // one moment in time for all queries of a view
public class MarketQueryService {
    private static final int DEPTH = 60, TRADES = 40;

    private final JdbcClient jdbc;

    public MarketQueryService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public View view(String instrument) {
        String symbol = instrument.trim().toUpperCase(Locale.ROOT);
        return new View(symbol, side(symbol, "BUY"), side(symbol, "SELL"), trades(symbol, TRADES), day(symbol));
    }

    private List<Order> side(String symbol, String side) {
        return jdbc.sql("""
            select id, limit_price price, open_qty open from order_book_row
            where instrument = ? and side = ? and status in ('NEW', 'PARTIALLY_FILLED') and limit_price is not null
            order by case when side = 'BUY' then -limit_price else limit_price end, priority limit ?""").params(symbol, side, DEPTH).query(Order.class).list();
    }

    public List<Trade> trades(String symbol, int count) {
        return jdbc.sql("select id, price, quantity, buy_order_id, sell_order_id, taker_side, executed_at at from trade_history where instrument = ? order by id desc limit ?")
            .params(symbol, count).query(Trade.class).list();
    }

    private Day day(String symbol) {
        return jdbc.sql("""
            with t as (select * from trade_history where instrument = ? and executed_at > now() - interval '1 day')
            select (select price from trade_history where instrument = ? order by id desc limit 1) last, (select price from t order by id limit 1) open,
              max(price) high, min(price) low, coalesce(sum(quantity), 0) volume, count(*) trades from t""").params(symbol, symbol).query(Day.class).single();
    }

    public List<Summary> summaries() {
        return jdbc.sql("select distinct instrument from order_book_row union select distinct instrument from trade_history order by 1").query(String.class).list().stream().map(symbol -> {
            var line = new ArrayList<>(trades(symbol, 200).stream().map(Trade::price).toList());
            Collections.reverse(line);
            var thin = new ArrayList<BigDecimal>();
            for (int i = 0; i < line.size(); i += Math.max(1, line.size() / 48)) thin.add(line.get(i));
            return new Summary(symbol, best(side(symbol, "BUY")), best(side(symbol, "SELL")), day(symbol), thin);
        }).toList();
    }

    private static BigDecimal best(List<Order> side) {
        return side.isEmpty() ? null : side.getFirst().price();
    }

    public List<Bar> bars(String instrument, int size, int count) {
        String symbol = instrument.trim().toUpperCase(Locale.ROOT);
        // Bars are counted from the first trade ever kept, so a finished bar never changes when new trades arrive.
        return jdbc.sql("""
            with numbered as (select id, price, quantity, executed_at, (row_number() over (order by id) - 1) / :size as bar from trade_history where instrument = :symbol)
            select min(id) first_trade, (array_agg(price order by id))[1] open, max(price) high, min(price) low, (array_agg(price order by id desc))[1] as close,
              sum(quantity) volume, min(executed_at) as "from", max(executed_at) as "to" from numbered
            group by bar order by bar desc limit :count""").param("symbol", symbol).param("size", size).param("count", count).query(Bar.class).list().reversed();
    }
}
