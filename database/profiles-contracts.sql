USE touragent;

-- Зарегистрированный клиент может оформить заявку без паспортных данных и адреса.
ALTER TABLE client
    MODIFY c_adress VARCHAR(100) NULL,
    MODIFY number_of_passport INT NULL,
    MODIFY series_of_passport INT NULL,
    MODIFY other VARCHAR(50) NULL;

CREATE TABLE IF NOT EXISTS account_profile (
    account_id INT PRIMARY KEY,
    surname VARCHAR(30) NOT NULL,
    name VARCHAR(30) NOT NULL,
    patronymic VARCHAR(35) NOT NULL,
    number_phone VARCHAR(12) NOT NULL,
    client_id INT UNIQUE,
    FOREIGN KEY (account_id) REFERENCES account (id) ON DELETE CASCADE,
    FOREIGN KEY (client_id) REFERENCES client (ID_client) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS booking_contract (
    booking_id INT PRIMARY KEY,
    contract_id INT NOT NULL UNIQUE,
    FOREIGN KEY (booking_id) REFERENCES booking (id) ON DELETE CASCADE,
    FOREIGN KEY (contract_id) REFERENCES contract (ID_contract) ON DELETE CASCADE
) ENGINE=InnoDB;
