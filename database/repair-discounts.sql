SET NAMES utf8mb4;

-- Match only bytes created when the original UTF-8 literals were read as latin1.
UPDATE sale
JOIN (
    SELECT 'Сельский житель' AS saved_label, 'Сельский житель' AS fixed_label
    UNION ALL SELECT 'Постоянный', 'Постоянный'
    UNION ALL SELECT 'Отсутствует', 'Отсутствует'
    UNION ALL SELECT 'Отсутсвует', 'Отсутствует'
) AS labels
  ON CAST(sale.category AS BINARY) = CAST(
       CONVERT(CONVERT(CAST(labels.saved_label AS BINARY) USING latin1) USING utf8mb4)
       AS BINARY
     )
SET sale.category = labels.fixed_label;
