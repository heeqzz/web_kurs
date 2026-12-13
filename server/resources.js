const text = (name, label, max) => ({ name, label, type: 'text', max });
const number = (name, label, min, max) => ({ name, label, type: 'number', min, max });
const link = (name, label, resource) => ({ name, label, type: 'link', resource });
const date = (name, label) => ({ name, label, type: 'datetime-local' });

export const resources = {
  contracts: {
    label: 'Договоры', singular: 'договор', table: 'contract', id: 'ID_contract',
    fields: [
      link('c_ID_client', 'Клиент', 'clients'),
      link('c_ID_voucher', 'Путёвка', 'vouchers'),
      link('c_ID_sale', 'Скидка клиента', 'discounts'),
      date('date_of_stay', 'Заезд'), date('departure_date', 'Выезд'),
    ],
    columns: ['c_ID_client', 'c_ID_voucher', 'date_of_stay', 'departure_date', 'c_cost'],
  },
  clients: {
    label: 'Клиенты', singular: 'клиента', table: 'client', id: 'ID_client',
    fields: [
      text('surname', 'Фамилия', 30), text('name', 'Имя', 30), text('patronymic', 'Отчество', 35),
      text('number_phone', 'Телефон', 12), { ...text('c_adress', 'Адрес', 100), optional: true },
      { ...number('series_of_passport', 'Серия паспорта', 0, 9999), digits: 4, optional: true },
      { ...number('number_of_passport', 'Номер паспорта', 0, 999999), digits: 6, optional: true },
      { ...text('other', 'Кем выдан паспорт', 50), optional: true },
      { name: 'regular_customer', label: 'Постоянный клиент', type: 'checkbox' },
    ],
    columns: ['surname', 'name', 'patronymic', 'number_phone', 'regular_customer'],
  },
  vouchers: {
    label: 'Путёвки', singular: 'путёвку', table: 'voucher', id: 'ID_voucher',
    fields: [
      link('v_ID_hotel', 'Отель', 'hotels'), link('v_ID_recreation', 'Вид отдыха', 'recreations'),
      text('length_of_stay', 'Длительность', 8),
      { ...number('v_cost', 'Цена', 0, 999999.99), step: 0.01 },
    ],
    columns: ['v_ID_hotel', 'v_ID_recreation', 'length_of_stay', 'v_cost'],
  },
  hotels: {
    label: 'Отели', singular: 'отель', table: 'hotel', id: 'ID_hotel',
    fields: [text('h_name', 'Название', 30), text('country', 'Страна', 20),
      text('h_adress', 'Адрес', 70), text('category', 'Категория', 5)],
    columns: ['h_name', 'country', 'h_adress', 'category'],
  },
  discounts: {
    label: 'Скидки', singular: 'скидку', table: 'sale', id: 'ID_sale',
    fields: [link('s_ID_client', 'Клиент', 'clients'), text('category', 'Категория', 50),
      number('size', 'Скидка, %', 0, 100)],
    columns: ['s_ID_client', 'category', 'size'],
  },
  recreations: {
    label: 'Виды отдыха', singular: 'вид отдыха', table: 'recreation', id: 'ID_recreation',
    fields: [text('recreation', 'Название', 20)],
    columns: ['recreation'],
  },
};

export function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function parseId(value) {
  if (!['string', 'number'].includes(typeof value) || !/^\d+$/.test(String(value)) ||
      Number(value) < 1 || Number(value) > 2147483647) {
    fail(400, 'Некорректный номер записи.');
  }
  return Number(value);
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return false;
  const normalized = value.length === 16 ? value + ':00' : value;
  const date = new Date(normalized + 'Z');
  return normalized >= '1000' && Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 19) === normalized;
}

export function readFields(resource, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Ожидается объект JSON.');
  const result = {};
  for (const field of resource.fields) {
    const value = body[field.name];
    const invalid = () => fail(400, 'Проверьте поле «' + field.label + '».');
    if (field.optional && (value == null || value === '')) {
      result[field.name] = null;
    } else if (field.type === 'text') {
      if (typeof value !== 'string' || !value.trim() || value.trim().length > field.max) invalid();
      result[field.name] = value.trim();
    } else if (field.type === 'checkbox') {
      if (typeof value !== 'boolean') invalid();
      result[field.name] = Number(value);
    } else if (field.type === 'datetime-local') {
      if (!validDate(value)) invalid();
      result[field.name] = (value.length === 16 ? value + ':00' : value).replace('T', ' ');
    } else {
      const decimal = field.step === 0.01;
      const pattern = decimal ? /^\d+(\.\d{1,2})?$/ : /^\d+$/;
      if (!['string', 'number'].includes(typeof value) || !pattern.test(String(value))) invalid();
      const numeric = Number(value);
      if (numeric < (field.min ?? 1) || numeric > (field.max ?? 2147483647)) invalid();
      if (field.digits && String(value).length !== field.digits) invalid();
      result[field.name] = numeric;
    }
  }
  if (result.departure_date <= result.date_of_stay) fail(400, 'Выезд должен быть позже заезда.');
  return result;
}
