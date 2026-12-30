package com.aghaz.orderbook.trading.messaging;

import static org.assertj.core.api.Assertions.*;
import static org.awaitility.Awaitility.await;

import com.aghaz.orderbook.shared_contracts.messaging.EventTopics;
import com.aghaz.orderbook.trading.app.OrderCommandService;
import com.aghaz.orderbook.trading.domain.*;
import com.aghaz.orderbook.trading.dto.PlaceOrderRequest;
import java.math.BigDecimal;
import java.time.Duration;
import java.util.*;
import org.apache.kafka.clients.consumer.*;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.junit.jupiter.*;
import org.testcontainers.kafka.KafkaContainer;
import tools.jackson.databind.*;

/** From an order to Kafka and back, with a real broker. */
@Testcontainers
@SpringBootTest(properties = {"app.kafka.enabled=true", "spring.kafka.producer.properties.max.block.ms=1500", "spring.datasource.url=jdbc:tc:postgresql:18-alpine:///relay?TC_DAEMON=true"})
@ActiveProfiles("test")
class OutboxRelayTest {
    @Container @ServiceConnection static final KafkaContainer KAFKA = new KafkaContainer("apache/kafka-native:4.1.0");

    @Autowired OrderCommandService orders;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper json;

    @Test
    void everyEventArrivesOnceInOrderAndTheBrokerMayGoAwayForAWhile() {
        for (int i = 1; i <= 30; i++) orders.place(1, new PlaceOrderRequest("ACME", Side.SELL, OrderType.LIMIT, new BigDecimal("10"), i));
        await().atMost(Duration.ofSeconds(15)).until(() -> waiting() == 0);

        KAFKA.getDockerClient().pauseContainerCmd(KAFKA.getContainerId()).exec();
        try {
            orders.place(1, new PlaceOrderRequest("ACME", Side.SELL, OrderType.LIMIT, new BigDecimal("10"), 31));
            await().pollDelay(Duration.ofMillis(800)).until(() -> waiting() == 1);
        } finally {
            KAFKA.getDockerClient().unpauseContainerCmd(KAFKA.getContainerId()).exec();
        }
        await().atMost(Duration.ofSeconds(30)).until(() -> waiting() == 0);

        // The same quantities, in the order they were placed. A repeat after the outage would carry the same event id.
        var seen = new LinkedHashMap<String, Long>();
        var config = Map.<String, Object>of(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, KAFKA.getBootstrapServers(), ConsumerConfig.GROUP_ID_CONFIG, "test", ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        try (var consumer = new KafkaConsumer<>(config, new StringDeserializer(), new StringDeserializer())) {
            consumer.subscribe(List.of(EventTopics.ORDER_CHANGED));
            await().atMost(Duration.ofSeconds(20)).until(() -> {
                consumer.poll(Duration.ofMillis(300)).forEach(r -> {
                    assertThat(r.key()).isEqualTo("ACME");
                    var e = json.readTree(r.value());
                    seen.putIfAbsent(e.get("eventId").asString(), e.get("originalQty").asLong());
                });
                return seen.size() >= 31;
            });
        }
        assertThat(seen.values()).containsExactlyElementsOf(java.util.stream.LongStream.rangeClosed(1, 31).boxed().toList());
    }

    int waiting() {
        return jdbc.queryForObject("select count(*) from outbox_event where published_at is null", Integer.class);
    }
}
