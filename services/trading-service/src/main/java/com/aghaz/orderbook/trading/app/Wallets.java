package com.aghaz.orderbook.trading.app;

import com.aghaz.orderbook.shared_contracts.exceptions.BusinessRuleException;
import java.math.*;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.*;

/**
 * What every trader owns. An order collects all its movements first and applies them at the end, always in the same sequence of
 * traders and assets. Orders for different instruments run side by side and touch the same wallets, and that sequence is what
 * keeps two of them from waiting for each other for ever.
 */
@Component
public class Wallets {
    public static final String CASH = "CASH";
    static final BigDecimal OPENING_CASH = new BigDecimal("50000");
    /** Everybody also starts with this much worth of each material. */
    static final BigDecimal OPENING_MATERIAL = new BigDecimal("5000");

    private record Key(long trader, String asset) implements Comparable<Key> {
        public int compareTo(Key o) {
            return Comparator.comparingLong(Key::trader).thenComparing(Key::asset).compare(this, o);
        }
    }
    public record Balance(String asset, BigDecimal available, BigDecimal reserved) {}
    public record Wallet(BigDecimal openingValue, List<Balance> balances) {}

    public static final class Movements {
        private final SortedMap<Key, BigDecimal[]> all = new TreeMap<>();

        public Movements add(long trader, String asset, BigDecimal available, BigDecimal reserved) {
            all.merge(new Key(trader, asset), new BigDecimal[] {available, reserved}, (a, b) -> new BigDecimal[] {a[0].add(b[0]), a[1].add(b[1])});
            return this;
        }

        public Movements setAside(long trader, String asset, BigDecimal amount) {
            return add(trader, asset, amount.negate(), amount);
        }
    }

    private final JdbcClient jdbc;

    public Wallets(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Traders below zero are the house: they keep the demo market moving and never run out. */
    public static boolean isHouse(long trader) {
        return trader < 0;
    }

    @Transactional
    public void open(long trader) {
        if (jdbc.sql("select exists (select 1 from wallet_opening where trader_id = ?)").param(trader).query(Boolean.class).single()) return;
        BigDecimal times = isHouse(trader) ? new BigDecimal("20000") : BigDecimal.ONE;
        int first = jdbc.sql("insert into wallet_opening (trader_id, value) select ?, ? + sum(round(? / reference_price) * reference_price) from instrument on conflict do nothing")
            .params(trader, OPENING_CASH.multiply(times), OPENING_MATERIAL.multiply(times)).update();
        if (first == 0) return; // somebody else is opening it at this moment
        jdbc.sql("""
            insert into wallet (trader_id, asset, available, reserved)
            select * from (select ?::bigint t, 'CASH' a, ?::numeric v, 0 r union all select ?, symbol, round(? / reference_price), 0 from instrument) x order by a
            on conflict (trader_id, asset) do update set available = wallet.available + excluded.available""")
            .params(trader, OPENING_CASH.multiply(times), trader, OPENING_MATERIAL.multiply(times)).update();
    }

    @Transactional
    public Wallet of(long trader) {
        open(trader);
        var value = jdbc.sql("select value from wallet_opening where trader_id = ?").param(trader).query(BigDecimal.class).single();
        return new Wallet(value, jdbc.sql("select asset, available, reserved from wallet where trader_id = ? order by asset").param(trader).query(Balance.class).list());
    }

    /** All or nothing: if the trader who acts cannot pay, the whole order is undone. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void apply(Movements movements, long acting) {
        movements.all.forEach((key, change) -> {
            var now = jdbc.sql("select asset, available, reserved from wallet where trader_id = ? and asset = ? for update").params(key.trader, key.asset).query(Balance.class).single();
            var available = now.available.add(change[0]);
            if (available.signum() < 0) {
                if (key.trader != acting) throw new IllegalStateException("Wallet of a resting order does not cover it: " + key);
                var need = plain(change[0].negate());
                throw new BusinessRuleException(key.asset.equals(CASH) ? "This needs %s and %s is free.".formatted(need, plain(now.available)) : "This sells %s and you have %s free.".formatted(need, plain(now.available)));
            }
            jdbc.sql("update wallet set available = ?, reserved = ? where trader_id = ? and asset = ?").params(available, now.reserved.add(change[1]), key.trader, key.asset).update();
        });
    }

    private static String plain(BigDecimal v) {
        return v.setScale(2, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
    }
}
