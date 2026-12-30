package com.aghaz.orderbook.auth.security;

import com.nimbusds.jose.jwk.*;
import com.nimbusds.jose.jwk.source.*;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Component;

/** Signs tokens with a private key that never leaves this service. The others check them with the public half. */
@Component
public class JwtTokenService {
    private final RSAKey key;
    private final JwtEncoder encoder;
    private final String issuer;
    private final long ttlSeconds;

    public JwtTokenService(@Value("${app.security.jwt.private-key-file:}") String keyFile, @Value("${app.security.jwt.issuer}") String issuer, @Value("${app.security.jwt.ttl-seconds:21600}") long ttlSeconds) throws Exception {
        this.key = keyFile.isBlank() ? generated() : JWK.parseFromPEMEncodedObjects(Files.readString(Path.of(keyFile))).toRSAKey();
        this.encoder = new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(new RSAKey.Builder(key).keyID(key.computeThumbprint().toString()).keyUse(KeyUse.SIGNATURE).build())));
        this.issuer = issuer;
        this.ttlSeconds = ttlSeconds;
    }

    private static RSAKey generated() throws Exception {
        LoggerFactory.getLogger(JwtTokenService.class).warn("No signing key is configured. Using a new one: everybody has to sign in again after a restart.");
        return new com.nimbusds.jose.jwk.gen.RSAKeyGenerator(2048).generate();
    }

    public String issue(long traderId, String username, String role) {
        Instant now = Instant.now();
        var claims = JwtClaimsSet.builder().issuer(issuer).subject(String.valueOf(traderId)).issuedAt(now).expiresAt(now.plusSeconds(ttlSeconds)).claim("username", username).claim("roles", List.of(role)).build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).build(), claims)).getTokenValue();
    }

    /** Only the public half. */
    public Map<String, Object> publicKeys() throws Exception {
        return new JWKSet(new RSAKey.Builder(key.toPublicJWK()).keyID(key.computeThumbprint().toString()).keyUse(KeyUse.SIGNATURE).algorithm(com.nimbusds.jose.JWSAlgorithm.RS256).build()).toJSONObject();
    }
}
