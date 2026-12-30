-- One server, one database for each service. No service can read another one's tables by accident.
create database auth;
create database trading;
create database market;
