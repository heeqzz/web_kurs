CREATE DATABASE IF NOT EXISTS touragent CHARACTER SET utf8mb4;
USE touragent;
SET NAMES utf8mb4;

CREATE TABLE client (
    ID_client INT AUTO_INCREMENT,
    surname VARCHAR(30) NOT NULL,
    name VARCHAR(30) NOT NULL,
    patronymic VARCHAR(35) NOT NULL,
    c_adress VARCHAR(100) NOT NULL,
    number_phone VARCHAR(12) NOT NULL,
    number_of_passport INT NOT NULL,
    series_of_passport INT NOT NULL,     
    other VARCHAR(50) NOT NULL,
    regular_customer BOOL NOT NULL,
    PRIMARY KEY (ID_client)
);

CREATE TABLE sale (
    ID_sale INT AUTO_INCREMENT,
    s_ID_client INT,
    category VARCHAR(50) NOT NULL,
    size INT NULL DEFAULT 0,
    PRIMARY KEY (ID_sale),
    FOREIGN KEY (s_ID_client) REFERENCES client (ID_client) ON DELETE CASCADE ON UPDATE CASCADE 
);

CREATE TABLE recreation(
    ID_recreation INT AUTO_INCREMENT,
    recreation VARCHAR(20) NOT NULL,
    PRIMARY KEY (ID_recreation)
);

CREATE TABLE hotel(
    ID_hotel INT AUTO_INCREMENT,
    h_name VARCHAR(30) NOT NULL,
    country VARCHAR(20) NOT NULL,
    h_adress VARCHAR(70) NOT NULL,
    category VARCHAR(5) NOT NULL,
    PRIMARY KEY (ID_hotel)
);

CREATE TABLE voucher (
    ID_voucher INT AUTO_INCREMENT,
    v_ID_recreation INT,
    v_ID_hotel INT,
    length_of_stay VARCHAR(8) NOT NULL,
    v_cost DECIMAL(8,2) NOT NULL DEFAULT '0.00',
    PRIMARY KEY (ID_voucher),
    FOREIGN KEY (v_ID_recreation) REFERENCES recreation (ID_recreation) ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (v_ID_hotel) REFERENCES hotel (ID_hotel) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE contract (
    ID_contract INT AUTO_INCREMENT,
    date_of_stay DATETIME NOT NULL,
    departure_date DATETIME NOT NULL,
    c_cost DECIMAL(8,2) NULL DEFAULT '0.00',
    c_ID_client INT,
    c_ID_voucher INT,
    c_ID_sale INT,
    PRIMARY KEY (ID_contract),
    FOREIGN KEY (c_ID_client) REFERENCES client (ID_client) ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (c_ID_voucher) REFERENCES voucher (ID_voucher) ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (c_ID_sale) REFERENCES sale (ID_sale) ON DELETE CASCADE ON UPDATE CASCADE
);
DELIMITER //

CREATE TRIGGER new_cost
BEFORE INSERT ON contract
FOR EACH ROW
BEGIN
    DECLARE voucher_cost DECIMAL(8,2);
    DECLARE discount_size INT;

    SELECT v.v_cost
    INTO voucher_cost
    FROM voucher v
    WHERE v.ID_voucher = NEW.c_ID_voucher;

    SELECT s.size
    INTO discount_size
    FROM sale s
    WHERE s.ID_sale = NEW.c_ID_sale;

    SET NEW.c_cost = voucher_cost * (1 - discount_size / 100.0);
END//

CREATE TRIGGER after_client_insert
AFTER INSERT ON client
FOR EACH ROW
BEGIN
    IF NEW.c_adress NOT LIKE '%Пенза%' THEN
        INSERT INTO sale (s_ID_client, category, size)
        VALUES (NEW.ID_client, 'Сельский житель', 5);
    END IF;
    IF NEW.regular_customer = 1 THEN
        INSERT INTO sale (s_ID_client, category, size)
        VALUES (NEW.ID_client, 'Постоянный', 10);
    END IF;
    IF NEW.regular_customer = 0 AND NEW.c_adress LIKE '%Пенза%' THEN
        INSERT INTO sale (s_ID_client, category, size)
        VALUES (NEW.ID_client, 'Отсутствует', 0);
    END IF;

END//

DELIMITER ;
