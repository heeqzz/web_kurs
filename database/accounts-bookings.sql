USE touragent;

CREATE TABLE IF NOT EXISTS registration_lock (
    id TINYINT PRIMARY KEY
) ENGINE=InnoDB;

INSERT IGNORE INTO registration_lock (id) VALUES (1);

CREATE TABLE IF NOT EXISTS account (
    id INT AUTO_INCREMENT PRIMARY KEY,
    login VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
    password_hash VARCHAR(255) CHARACTER SET ascii NOT NULL,
    role ENUM('admin', 'client') NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS account_session (
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    account_id INT NOT NULL,
    expires_at DATETIME NOT NULL,
    INDEX (expires_at),
    FOREIGN KEY (account_id) REFERENCES account (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS booking (
    id INT AUTO_INCREMENT PRIMARY KEY,
    account_id INT NOT NULL,
    voucher_id INT NOT NULL,
    arrival DATE NOT NULL,
    price DECIMAL(8,2) NOT NULL,
    status ENUM('pending', 'confirmed', 'rejected') NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (account_id) REFERENCES account (id),
    FOREIGN KEY (voucher_id) REFERENCES voucher (ID_voucher)
) ENGINE=InnoDB;
