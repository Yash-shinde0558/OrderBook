package com.aghaz.orderbook.marketdata.realtime;

import com.aghaz.orderbook.marketdata.app.MarketQueryService;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Collects what changed and sends each instrument at most eight times a second, however busy it is. */
@Component
public class Broadcaster {
    private final SimpMessagingTemplate socket;
    private final MarketQueryService market;
    private final Set<String> changed = ConcurrentHashMap.newKeySet();

    public Broadcaster(SimpMessagingTemplate socket, MarketQueryService market) {
        this.socket = socket;
        this.market = market;
    }

    public void changed(String symbol) {
        changed.add(symbol);
    }

    @Scheduled(fixedDelay = 125)
    void send() {
        for (var symbol : List.copyOf(changed)) {
            changed.remove(symbol); // before reading, so that a change in between is sent again
            socket.convertAndSend("/topic/market/" + symbol, market.view(symbol));
        }
    }
}
