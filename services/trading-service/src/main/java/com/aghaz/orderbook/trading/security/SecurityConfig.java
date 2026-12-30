package com.aghaz.orderbook.trading.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.SecurityFilterChain;
import java.util.List;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .csrf(csrf -> csrf.disable())
                .cors(Customizer.withDefaults())
                .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers("/actuator/health").permitAll()

                        // public endpoints
                        .requestMatchers("/api/system/status").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/instruments").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/presence").permitAll()
                        .requestMatchers("/api/wallet").authenticated()

                        // protected trader endpoints
                        .requestMatchers("/api/trades/mine").authenticated()
                        .requestMatchers("/api/orders/**").authenticated()

                        // admin only
                        .requestMatchers("/api/admin/**").hasRole("ADMIN")

                        // public market-style trade endpoint only for instrument path

                        .anyRequest().denyAll()
                )
                .oauth2ResourceServer(o -> o.jwt(j -> j.jwtAuthenticationConverter(SecurityConfig::whoIs))
                        .authenticationEntryPoint((req, res, e) -> res.sendError(401, "Authentication required")))
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((req, res, e) ->
                                res.sendError(401, "Authentication required"))
                        .accessDeniedHandler((req, res, e) ->
                                res.sendError(403, "Access denied"))
                );


        return http.build();
    }

    @Bean
    UserDetailsService userDetailsService() {
        return username -> {
            throw new UsernameNotFoundException("Default login is disabled");
        };
    }

    /** The subject is the trader's id; the roles were written by the auth service. */
    private static AbstractAuthenticationToken whoIs(Jwt jwt) {
        List<String> roles = jwt.getClaimAsStringList("roles");
        return new JwtAuthenticationToken(jwt, roles == null ? List.of() : AuthorityUtils.createAuthorityList(roles), jwt.getSubject());
    }
}
