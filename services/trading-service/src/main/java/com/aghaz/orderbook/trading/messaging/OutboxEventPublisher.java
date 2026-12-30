package com.aghaz.orderbook.trading.messaging;

import com.aghaz.orderbook.shared_contracts.messaging.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.*;
import tools.jackson.databind.ObjectMapper;

/** Writes events next to the change they describe. If the transaction fails, so does the event. */
@Component
@Transactional(propagation = Propagation.MANDATORY)
public class OutboxEventPublisher implements TradingEventPublisher {
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    public OutboxEventPublisher(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Override
    public void orderChanged(OrderChangedEvent event) {
        store(EventTopics.ORDER_CHANGED, event.instrument(), event);
    }

    @Override
    public void tradeExecuted(TradeExecutedEvent event) {
        store(EventTopics.TRADE_EXECUTED, event.instrument(), event);
    }

    private void store(String topic, String key, Object event) {
        jdbc.sql("insert into outbox_event (topic, message_key, payload) values (?, ?, ?)").params(topic, key, json.writeValueAsString(event)).update();
    }
}
