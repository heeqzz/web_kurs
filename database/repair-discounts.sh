#!/bin/sh
set -eu

query() {
    MYSQL_PWD="$MYSQL_PASSWORD" mysql --default-character-set=utf8mb4 --user="$MYSQL_USER" --database="$MYSQL_DATABASE" "$@"
}

correct_trigger=$(query --batch --skip-column-names --execute="
    SELECT COUNT(*) FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA = DATABASE()
      AND TRIGGER_NAME = 'after_client_insert'
      AND CHARACTER_SET_CLIENT = 'utf8mb4'
")

if [ "$correct_trigger" != 1 ]; then
    trigger=$(tr -d '\r' < /docker-entrypoint-initdb.d/01-schema.sql |
        sed -n '/^CREATE TRIGGER after_client_insert$/,/^END\/\/$/p')
    if [ -z "$trigger" ]; then
        echo 'after_client_insert definition missing from schema.sql' >&2
        exit 1
    fi
    {
        printf '%s\n' 'SET NAMES utf8mb4;' 'DROP TRIGGER IF EXISTS after_client_insert;' 'DELIMITER //'
        printf '%s\n' "$trigger" 'DELIMITER ;'
    } | query
fi

query < /usr/local/share/touragent/repair-discounts.sql
