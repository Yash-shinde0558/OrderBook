package com.aghaz.orderbook.trading.api;

import com.aghaz.orderbook.trading.infra.repo.InstrumentRepo;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.data.domain.Sort;
import org.springframework.web.bind.annotation.*;

@RestController
public class InstrumentController {
    public record Instrument(String symbol, String name, String unit, BigDecimal tickSize, BigDecimal referencePrice, boolean halted) {}

    private final InstrumentRepo instruments;

    public InstrumentController(InstrumentRepo instruments) {
        this.instruments = instruments;
    }

    public record Trading(@jakarta.validation.constraints.NotNull Boolean halted) {}

    /** Stops or resumes trading. Orders that wait keep waiting and can still be cancelled. */
    @PutMapping("/api/admin/instruments/{symbol}")
    @org.springframework.transaction.annotation.Transactional
    public Instrument trading(@PathVariable String symbol, @jakarta.validation.Valid @RequestBody Trading in) {
        var i = instruments.lock(symbol.toUpperCase(Locale.ROOT)).orElseThrow(() -> new com.aghaz.orderbook.shared_contracts.exceptions.NotFoundException("Instrument not found."));
        i.setHalted(in.halted());
        return view(i);
    }

    private static Instrument view(com.aghaz.orderbook.trading.infra.entity.InstrumentEntity i) {
        return new Instrument(i.getSymbol(), i.getName(), i.getUnit(), i.getTickSize(), i.getReferencePrice(), i.isHalted());
    }

    @GetMapping("/api/instruments")
    public List<Instrument> all() {
        return instruments.findAll(Sort.by("name")).stream().map(InstrumentController::view).toList();
    }
}
