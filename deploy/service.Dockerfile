# All services are built once; SERVICE picks which one an image runs.
FROM maven:3-eclipse-temurin-25 AS build
WORKDIR /src
COPY pom.xml .
COPY services services
RUN mvn -q -B -DskipTests package

FROM eclipse-temurin:25-jre-alpine
ARG SERVICE
RUN adduser -D -H app
COPY --from=build /src/services/${SERVICE}/target/${SERVICE}-*.jar /app.jar
USER app
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60 -XX:+UseSerialGC"
ENTRYPOINT ["java", "-jar", "/app.jar"]
