package com.aghaz.orderbook.marketdata.infra.repo;

import com.aghaz.orderbook.marketdata.infra.entity.OrderBookRowEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface OrderBookRowRepo extends JpaRepository<OrderBookRowEntity, Long> {


}