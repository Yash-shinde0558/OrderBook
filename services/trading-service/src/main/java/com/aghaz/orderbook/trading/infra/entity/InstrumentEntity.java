package com.aghaz.orderbook.trading.infra.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import lombok.*;

@Entity
@Table(name = "instrument")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class InstrumentEntity {
    @Id
    private String symbol;
    private String name;
    private String unit;
    private BigDecimal tickSize;
    private BigDecimal referencePrice;
    @Setter
    private boolean halted;

    public boolean isOnTick(BigDecimal price) {
        return price.remainder(tickSize).signum() == 0;
    }
}
