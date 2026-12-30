package com.aghaz.orderbook.trading.api;

import com.aghaz.orderbook.trading.app.HouseTraders;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
public class PresenceController {
    private final ObjectProvider<HouseTraders> house;

    public PresenceController(ObjectProvider<HouseTraders> house) {
        this.house = house;
    }

    @PostMapping("/api/presence")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void watching() {
        house.ifAvailable(HouseTraders::somebodyIsWatching);
    }
}
