package com.aghaz.orderbook.trading.api;

import com.aghaz.orderbook.trading.app.Wallets;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
public class WalletController {
    private final Wallets wallets;

    public WalletController(Wallets wallets) {
        this.wallets = wallets;
    }

    @GetMapping("/api/wallet")
    public Wallets.Wallet mine(Authentication auth) {
        return wallets.of(Long.parseLong(auth.getName()));
    }
}
