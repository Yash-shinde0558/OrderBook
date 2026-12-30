package com.aghaz.orderbook.auth.app;

import com.aghaz.orderbook.auth.security.JwtTokenService;
import java.security.SecureRandom;
import java.util.concurrent.TimeUnit;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.*;

@RestController
public class Guests {
    public record Guest(String token, String username) {}

    private final JdbcClient jdbc;
    private final JwtTokenService tokens;
    private final SecureRandom random = new SecureRandom();

    public Guests(JdbcClient jdbc, JwtTokenService tokens) {
        this.jdbc = jdbc;
        this.tokens = tokens;
    }

    /** There is no password: "!" matches nothing, so the account can only be used with the token handed out here. */
    @PostMapping("/api/auth/guest")
    @ResponseStatus(HttpStatus.CREATED)
    public Guest enter() {
        while (true) {
            var name = "guest_" + Long.toString(random.nextLong(36L * 36 * 36 * 36 * 36, 36L * 36 * 36 * 36 * 36 * 36), 36);
            var id = jdbc.sql("insert into trader_account (username, password_hash, role, guest, created_at) values (?, '!', 'ROLE_TRADER', true, now()) on conflict do nothing returning id").param(name).query(Long.class).optional();
            if (id.isPresent()) return new Guest(tokens.issue(id.get(), name, "ROLE_TRADER"), name);
        }
    }

    @Scheduled(fixedDelay = 6, initialDelay = 1, timeUnit = TimeUnit.HOURS)
    void forget() {
        jdbc.sql("delete from trader_account where guest and created_at < now() - interval '7 days'").update();
    }
}
