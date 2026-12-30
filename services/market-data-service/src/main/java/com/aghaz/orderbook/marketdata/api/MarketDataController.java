package com.aghaz.orderbook.marketdata.api;

import com.aghaz.orderbook.marketdata.app.*;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class MarketDataController {
    private final MarketQueryService market;

    public MarketDataController(MarketQueryService market) {
        this.market = market;
    }

    /** All instruments at a glance. */
    @GetMapping("/markets")
    public List<Market.Summary> markets() {
        return market.summaries();
    }

    @GetMapping("/orderbook/{symbol}")
    public Market.View book(@PathVariable String symbol) {
        return market.view(symbol);
    }

    @GetMapping("/bars/{symbol}")
    public List<Market.Bar> bars(@PathVariable String symbol, @RequestParam(defaultValue = "20") int size, @RequestParam(defaultValue = "80") int count) {
        return market.bars(symbol, Math.clamp(size, 1, 500), Math.clamp(count, 1, 300));
    }
}
