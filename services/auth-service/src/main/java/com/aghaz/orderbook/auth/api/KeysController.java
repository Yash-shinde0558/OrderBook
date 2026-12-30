package com.aghaz.orderbook.auth.api;

import com.aghaz.orderbook.auth.security.JwtTokenService;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
class KeysController {
    private final JwtTokenService tokens;

    KeysController(JwtTokenService tokens) {
        this.tokens = tokens;
    }

    @GetMapping("/.well-known/jwks.json")
    Map<String, Object> keys() throws Exception {
        return tokens.publicKeys();
    }
}
