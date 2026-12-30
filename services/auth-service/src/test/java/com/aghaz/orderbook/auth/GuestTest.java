package com.aghaz.orderbook.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.aghaz.orderbook.auth.app.Guests;
import com.nimbusds.jwt.SignedJWT;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class GuestTest {
    @Autowired Guests guests;
    @Autowired PasswordEncoder passwords;

    @Test
    void aGuestIsAnOrdinaryTraderWhomNobodyElseCanSignInAs() throws Exception {
        var one = guests.enter();
        var two = guests.enter();
        assertThat(one.username()).startsWith("guest_").isNotEqualTo(two.username());
        var claims = SignedJWT.parse(one.token()).getJWTClaimsSet();
        assertThat(claims.getStringListClaim("roles")).containsExactly("ROLE_TRADER");
        assertThat(claims.getSubject()).isNotEqualTo(SignedJWT.parse(two.token()).getJWTClaimsSet().getSubject());
        for (var guess : new String[] {"!", "", one.username()}) assertThat(passwords.matches(guess, "!")).isFalse();
    }
}
