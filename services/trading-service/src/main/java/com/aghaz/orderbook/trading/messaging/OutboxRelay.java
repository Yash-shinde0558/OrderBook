package com.aghaz.orderbook.trading.messaging;

import java.util.*;
import java.util.concurrent.TimeUnit;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Sends stored events to Kafka, in the order they were stored. An event is marked only after Kafka confirmed it, so after a crash
 * some are sent twice and none is lost. Consumers recognise repeats by the event id.
 */
@Component
@ConditionalOnProperty(name = "app.kafka.enabled", havingValue = "true", matchIfMissing = true)
public class OutboxRelay {
    private static final int BATCH = 200;
    /** Any constant will do. Whoever holds this lock is the one instance that sends. */
    private static final long LOCK = 7_240_001;

    private record Stored(long seq, String topic, String messageKey, String payload) {}

    private final JdbcClient jdbc;
    private final KafkaTemplate<String, String> kafka;
    private final TransactionTemplate tx;

    public OutboxRelay(JdbcClient jdbc, KafkaTemplate<String, String> kafka, TransactionTemplate tx) {
        this.jdbc = jdbc;
        this.kafka = kafka;
        this.tx = tx;
    }

    @Scheduled(fixedDelayString = "${app.outbox.interval-ms:100}")
    public void send() {
        while (Boolean.TRUE.equals(tx.execute(s -> sendBatch() == BATCH))) { /* until caught up */ }
    }

    private int sendBatch() {
        if (!jdbc.sql("select pg_try_advisory_xact_lock(?)").param(LOCK).query(Boolean.class).single()) return 0;
        var waiting = jdbc.sql("select seq, topic, message_key, payload from outbox_event where published_at is null order by seq limit " + BATCH).query(Stored.class).list();
        if (waiting.isEmpty()) return 0;
        try {
            var sent = waiting.stream().map(e -> kafka.send(e.topic, e.messageKey, e.payload)).toList();
            for (var s : sent) s.get(10, TimeUnit.SECONDS);
        } catch (Exception e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            throw new IllegalStateException("Kafka did not take the events; they stay stored and are tried again.", e);
        }
        jdbc.sql("update outbox_event set published_at = now() where seq in (:seqs)").param("seqs", waiting.stream().map(Stored::seq).toList()).update();
        return waiting.size();
    }

    @Scheduled(fixedDelay = 1, timeUnit = TimeUnit.HOURS)
    public void forgetOld() {
        int n = jdbc.sql("delete from outbox_event where published_at < now() - interval '1 day'").update();
        if (n > 0) LoggerFactory.getLogger(OutboxRelay.class).info("Removed {} sent events.", n);
    }
}
