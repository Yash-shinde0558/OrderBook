package com.aghaz.orderbook.trading.infra.repo;

import com.aghaz.orderbook.trading.infra.entity.InstrumentEntity;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.*;

public interface InstrumentRepo extends JpaRepository<InstrumentEntity, String> {

    /** Held until the transaction ends. Everything that changes a book starts here, so orders for one instrument are handled one after the other. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from InstrumentEntity i where i.symbol = :symbol")
    Optional<InstrumentEntity> lock(String symbol);
}
