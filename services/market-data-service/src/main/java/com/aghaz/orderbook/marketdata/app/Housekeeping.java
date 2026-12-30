package com.aghaz.orderbook.marketdata.app;

import java.util.concurrent.TimeUnit;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** This database can always be rebuilt from events, so it only keeps what the screens show. */
@Component
class Housekeeping {
    private final JdbcClient jdbc;

    Housekeeping(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Scheduled(fixedDelay = 15, initialDelay = 2, timeUnit = TimeUnit.MINUTES)
    void forget() {
        jdbc.sql("delete from order_book_row where status not in ('NEW', 'PARTIALLY_FILLED') and updated_at < now() - interval '1 hour'").update();
        // Whole bars only: dropping a part of the oldest one would shift all the others.
        jdbc.sql("""
            delete from trade_history h using (select instrument, id, row_number() over (partition by instrument order by id) n, count(*) over (partition by instrument) total from trade_history) k
            where h.id = k.id and k.n <= (greatest(k.total - 12000, 0) / 600) * 600""").update();
    }
}
