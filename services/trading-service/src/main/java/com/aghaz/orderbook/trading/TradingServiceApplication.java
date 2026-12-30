package com.aghaz.orderbook.trading;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
@org.springframework.scheduling.annotation.EnableScheduling
public class TradingServiceApplication {
	public static void main(String[] args) {
		SpringApplication.run(TradingServiceApplication.class, args);
	}
}