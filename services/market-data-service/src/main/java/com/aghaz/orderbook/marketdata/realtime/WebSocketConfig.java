package com.aghaz.orderbook.marketdata.realtime;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.*;

@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    /**
     * /ws is the websocket endpoint the browser connects to.
     * /topic/* are server-push destinations clients subscribe to.
     */
    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        // Only pages from the same address may connect, which is the default.
        registry.addEndpoint("/ws");
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/topic");     // simple in-memory broker
        registry.setApplicationDestinationPrefixes("/app");
    }
}