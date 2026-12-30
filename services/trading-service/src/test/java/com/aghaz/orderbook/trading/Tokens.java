package com.aghaz.orderbook.trading;

import java.util.List;
import org.springframework.security.oauth2.jwt.Jwt;

public final class Tokens {
    private Tokens() {}

    public static Jwt of(long traderId, String role) {
        return Jwt.withTokenValue("token").header("alg", "RS256").subject(String.valueOf(traderId)).claim("roles", List.of(role)).build();
    }
}
