FROM mysql:8.0
COPY schema.sql /docker-entrypoint-initdb.d/01-schema.sql
COPY accounts-bookings.sql /docker-entrypoint-initdb.d/02-accounts-bookings.sql
COPY profiles-contracts.sql /docker-entrypoint-initdb.d/03-profiles-contracts.sql
COPY demo.sql /docker-entrypoint-initdb.d/04-demo.sql
COPY repair-discounts.sh repair-discounts.sql /usr/local/share/touragent/
