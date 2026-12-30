package com.aghaz.orderbook.marketdata.messaging;

import com.aghaz.orderbook.marketdata.app.MarketProjectionService;
import com.aghaz.orderbook.marketdata.realtime.Broadcaster;
import com.aghaz.orderbook.shared_contracts.messaging.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "app.kafka.enabled", havingValue = "true", matchIfMissing = true)
public class MarketEvents {
    private final MarketProjectionService projection;
    private final Broadcaster broadcaster;

    public MarketEvents(MarketProjectionService projection, Broadcaster broadcaster) {
        this.projection = projection;
        this.broadcaster = broadcaster;
    }

    @KafkaListener(topics = EventTopics.ORDER_CHANGED, containerFactory = "orderChangedKafkaListenerFactory")
    public void orderChanged(OrderChangedEvent event) {
        projection.apply(event);
        broadcaster.changed(event.instrument());
    }

    @KafkaListener(topics = EventTopics.TRADE_EXECUTED, containerFactory = "tradeExecutedKafkaListenerFactory")
    public void tradeExecuted(TradeExecutedEvent event) {
        projection.apply(event);
        broadcaster.changed(event.instrument());
    }
}
