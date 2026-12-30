package com.aghaz.orderbook.auth;

import static org.assertj.core.api.Assertions.*;

import com.aghaz.orderbook.auth.security.JwtTokenService;
import com.nimbusds.jose.jwk.*;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.nimbusds.jose.proc.*;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.*;
import tools.jackson.databind.json.JsonMapper;

/** What another service can do with the published keys, and what it cannot. */
class SignedTokenTest {
    private static JwtDecoder readerOf(JwtTokenService service) throws Exception {
        var published = JsonMapper.shared().writeValueAsString(service.publicKeys());
        assertThat(published).doesNotContain("\"d\"", "\"p\"", "\"q\"");
        var processor = new DefaultJWTProcessor<SecurityContext>();
        processor.setJWSKeySelector(new JWSVerificationKeySelector<>(com.nimbusds.jose.JWSAlgorithm.RS256, new ImmutableJWKSet<>(JWKSet.parse(published))));
        return new NimbusJwtDecoder(processor);
    }

    @Test
    void thePublishedKeyChecksATokenAndNobodyElsesTokenPasses() throws Exception {
        var ours = new JwtTokenService("", "orderbook-auth", 60);
        var other = new JwtTokenService("", "orderbook-auth", 60);
        var token = readerOf(ours).decode(ours.issue(7, "ada", "ROLE_TRADER"));
        assertThat(token.getSubject()).isEqualTo("7");
        assertThat(token.getClaimAsStringList("roles")).containsExactly("ROLE_TRADER");
        assertThatThrownBy(() -> readerOf(ours).decode(other.issue(7, "ada", "ROLE_ADMIN"))).isInstanceOf(JwtException.class);
        var parts = ours.issue(7, "ada", "ROLE_TRADER").split("\\.");
        var forged = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString("{\"sub\":\"7\",\"roles\":[\"ROLE_ADMIN\"]}".getBytes());
        assertThatThrownBy(() -> readerOf(ours).decode(parts[0] + "." + forged + "." + parts[2])).isInstanceOf(JwtException.class);
    }
}
