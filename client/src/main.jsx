import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, sessionKey } from './api.js';
import './style.css';

const sections = [
  ['bookings', '◆', 'Заявки'],
  ['contracts', '▤', 'Договоры'], ['clients', '♙', 'Клиенты'],
  ['vouchers', '◇', 'Путёвки'], ['hotels', '▥', 'Отели'],
  ['discounts', '%', 'Скидки'], ['recreations', '☼', 'Виды отдыха'],
];

const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' });
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
const byId = (rows, key, id) => rows?.find(row => String(row[key]) === String(id));
const price = value => value == null ? '—' : money.format(Number(value));

function nameOf(type, row, data) {
  switch (type) {
    case 'clients': return [row.surname, row.name, row.patronymic].join(' ');
    case 'hotels': return row.h_name + ' · ' + row.country;
    case 'discounts': return row.category + ' · ' + (row.size == null ? '—' : row.size + '%');
    case 'recreations': return row.recreation;
    case 'vouchers': {
      const hotel = byId(data.hotels, 'ID_hotel', row.v_ID_hotel);
      return (hotel?.h_name || 'Путёвка №' + row.ID_voucher) + ' · ' + row.length_of_stay + ' · ' + price(row.v_cost);
    }
    default: return '';
  }
}

function display(row, key, resource, resources, data) {
  const value = row[key];
  if (value == null) return '—';
  const field = resource.fields.find(item => item.name === key);
  if (field?.type === 'link') {
    const linked = byId(data[field.resource], resources[field.resource].id, value);
    return linked ? nameOf(field.resource, linked, data) : '№ ' + value;
  }
  if (field?.type === 'datetime-local') {
    const date = new Date(value.replace(' ', 'T'));
    return Number.isNaN(date.getTime()) ? value : dateFormat.format(date);
  }
  if (field?.type === 'checkbox') return value ? 'Да' : 'Нет';
  if (['v_cost', 'c_cost'].includes(key)) return price(value);
  return value;
}

function RecordForm({ resource, resources, data, record, onClose, onSave }) {
  const dialog = useRef(null);
  const [values, setValues] = useState(() => Object.fromEntries(resource.fields.map(field => {
    const value = record?.[field.name];
    if (field.type === 'checkbox') return [field.name, Boolean(value)];
    if (field.type === 'datetime-local') return [field.name, value?.replace(' ', 'T') || ''];
    if (field.digits && value != null) return [field.name, String(value).padStart(field.digits, '0')];
    return [field.name, value ?? ''];
  })));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { dialog.current.showModal(); }, []);

  function update(field, value) {
    setValues(current => ({
      ...current,
      [field]: value,
      ...(field === 'c_ID_client' && { c_ID_sale: '' }),
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave(values);
      onClose();
    } catch (error) {
      setError(error.message);
      setBusy(false);
    }
  }

  function renderField(field) {
    const { name, type, max, min, digits } = field;
    if (type === 'link') {
      const id = resources[field.resource].id;
      const options = data[field.resource].filter(row => name !== 'c_ID_sale' ||
        (String(row.s_ID_client) === String(values.c_ID_client) && row.size != null));
      return (
        <select required value={values[name]} onChange={event => update(name, event.target.value)}>
          <option value="">{name === 'c_ID_sale' && !values.c_ID_client ? 'Сначала выберите клиента' : 'Выберите из списка'}</option>
          {options.map(row => <option key={row[id]} value={row[id]}>{nameOf(field.resource, row, data)}</option>)}
        </select>
      );
    }
    if (type === 'checkbox') {
      return <input type="checkbox" checked={values[name]} onChange={event => update(name, event.target.checked)} />;
    }
    return (
      <input required={!field.optional} type={digits ? 'text' : type} inputMode={digits ? 'numeric' : undefined}
        pattern={digits ? '[0-9]{' + digits + '}' : undefined} value={values[name]}
        maxLength={digits || (type === 'text' ? max : undefined)}
        min={type === 'number' && !digits ? min : undefined} max={type === 'number' && !digits ? max : undefined}
        step={type === 'datetime-local' ? 1 : field.step}
        onChange={event => update(name, event.target.value)} />
    );
  }

  return (
    <dialog ref={dialog} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <form onSubmit={submit}>
        <header className="dialog-header">
          <h2>{record ? 'Редактировать ' : 'Добавить '}{resource.singular}</h2>
          <button type="button" className="icon-button" aria-label="Закрыть" onClick={onClose} disabled={busy}>×</button>
        </header>
        <div className="fields">
          {resource.fields.map(field => (
            <label key={field.name} className={field.type === 'checkbox' ? 'check' : ''}>
              <span>{field.label}</span>{renderField(field)}
            </label>
          ))}
        </div>
        {resource.table === 'contract' && <p className="hint">Стоимость рассчитывается по цене путёвки с учётом скидки.</p>}
        {error && <p className="alert" role="alert">{error}</p>}
        <footer className="dialog-footer">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>Отмена</button>
          <button className="primary" disabled={busy}>{busy ? 'Сохранение…' : 'Сохранить'}</button>
        </footer>
      </form>
    </dialog>
  );
}

function AdminPanel({ account, onLogout }) {
  const [page, setPage] = useState('bookings');
  const [resources, setResources] = useState(null);
  const [data, setData] = useState(null);
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const options = { signal: controller.signal };
        const metadata = await api('/resources', options);
        const entries = await Promise.all(Object.keys(metadata).map(async key => [key, await api('/' + key, options)]));
        if (controller.signal.aborted) return;
        setResources(metadata);
        setData(Object.fromEntries(entries));
        setLoadError('');
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error.message);
      }
    }
    load();
    return () => controller.abort();
  }, [version]);

  const resource = resources?.[page];
  const rows = data?.[page] || [];
  const normalized = query.trim().toLocaleLowerCase('ru');
  const visible = rows.filter(row => normalized === '' || [row[resource.id],
    ...resource.columns.map(key => display(row, key, resource, resources, data)),
  ].some(value => String(value).toLocaleLowerCase('ru').includes(normalized)));

  function navigate(key) {
    setPage(key);
    setQuery('');
    setActionError('');
    setNotice('');
  }

  function refresh(message) {
    setNotice(message);
    setVersion(current => current + 1);
  }

  async function save(values) {
    const record = editor.record;
    await api('/' + page + (record ? '/' + record[resource.id] : ''), {
      method: record ? 'PUT' : 'POST',
      body: values,
    });
    refresh(record ? 'Изменения сохранены.' : 'Запись добавлена.');
  }

  async function remove(row) {
    const id = row[resource.id];
    const message = 'Удалить запись №' + id + '?' +
      (page === 'contracts' ? '' : ' Связанные записи могут быть удалены по правилам базы данных.');
    if (!window.confirm(message)) return;
    setDeleting(true);
    setActionError('');
    setNotice('');
    try {
      await api('/' + page + '/' + id, { method: 'DELETE' });
      setData(current => ({ ...current, [page]: current[page].filter(item => item[resource.id] !== id) }));
      refresh('Запись удалена.');
    } catch (error) {
      setActionError(error.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Разделы">
          {sections.map(([key, icon, label]) => (
            <button type="button" key={key} className={page === key ? 'selected' : ''}
              aria-current={page === key ? 'page' : undefined} onClick={() => navigate(key)}>
              <span aria-hidden="true">{icon}</span>{label}
            </button>
          ))}
        </nav>
        <AccountMenu account={account} onLogout={onLogout} />
      </aside>

      <main>
        {page === 'bookings' ? <BookingList admin onChange={() => setVersion(current => current + 1)} /> : <>
        <header className="page-header">
          <h1>{sections.find(([key]) => key === page)[2]}</h1>
          {resource && data && !loadError &&
            <button className="primary" onClick={() => { setNotice(''); setActionError(''); setEditor({}); }}>
              <span aria-hidden="true">＋</span> Добавить {resource.singular}
            </button>}
        </header>

        {loadError ? (
          <section className="panel connection">
            <p className="alert" role="alert">{loadError}</p>
            <button className="secondary" onClick={() => setVersion(current => current + 1)}>Повторить подключение</button>
          </section>
        ) : !data ? <p role="status">Загрузка данных…</p> : (
          <>
            {notice && <p className="notice" role="status">{notice}</p>}
            {actionError && <p className="alert" role="alert">{actionError}</p>}
            <section className="panel">
              <div className="toolbar">
                <input type="search" aria-label="Поиск по таблице" placeholder="Поиск по таблице" value={query} onChange={event => setQuery(event.target.value)} />
                <span>{visible.length} из {rows.length}</span>
              </div>
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">№</th>{resource.columns.map(key => (
                    <th scope="col" key={key}>{resource.fields.find(field => field.name === key)?.label || 'Стоимость'}</th>
                  ))}<th scope="col">Действия</th></tr></thead>
                  <tbody>
                    {visible.map(row => (
                      <tr key={row[resource.id]}>
                        <td className="record-id">{row[resource.id]}</td>
                        {resource.columns.map(key => <td key={key}>{display(row, key, resource, resources, data)}</td>)}
                        <td className="actions">
                          <button className="text-button" onClick={() => { setNotice(''); setActionError(''); setEditor({ record: row }); }}>Изменить</button>
                          <button className="text-button danger" disabled={deleting} onClick={() => remove(row)}>Удалить</button>
                        </td>
                      </tr>
                    ))}
                    {!visible.length && <tr><td className="empty" colSpan={resource.columns.length + 2}>
                      {rows.length ? 'По вашему запросу ничего не найдено.' : 'Записей пока нет.'}
                    </td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {editor && <RecordForm resource={resource} resources={resources} data={data} record={editor.record}
          onClose={() => setEditor(null)} onSave={save} />}
        </>}
      </main>
    </div>
  );
}

function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true">✦</span><strong>ТурАгент</strong></div>;
}

function ProfileFields() {
  return <>
    <label>Фамилия<input required name="surname" autoComplete="family-name" maxLength={30} /></label>
    <label>Имя<input required name="name" autoComplete="given-name" maxLength={30} /></label>
    <label>Отчество<input required name="patronymic" autoComplete="additional-name" maxLength={35} /></label>
    <label>Телефон<input required name="number_phone" type="tel" autoComplete="tel" maxLength={22} placeholder="+7 900 000-00-00" /></label>
  </>;
}

function AuthScreen({ onLogin }) {
  const [register, setRegister] = useState(false);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const session = await api('/auth/' + (register ? 'register' : 'login'), {
        method: 'POST', body,
      });
      onLogin(session);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="auth-page">
    <div className="auth-cover"><Brand /><p>Бронирование<br />путёвок</p></div>
    <main className="auth-main">
      <form className="auth-form" onSubmit={submit}>
        <h1>{register ? 'Регистрация' : 'Вход в аккаунт'}</h1>
        {register && <p className="hint">Первый зарегистрированный аккаунт получает роль администратора.</p>}
        {error && <p className="alert" role="alert">{error}</p>}
        <label>Логин<input required name="login" autoComplete="username" value={login}
          minLength={3} maxLength={32} onChange={event => setLogin(event.target.value)} /></label>
        <label>Пароль<input required name="password" type="password" value={password}
          autoComplete={register ? 'new-password' : 'current-password'}
          minLength={register ? 8 : 1} maxLength={128} onChange={event => setPassword(event.target.value)} /></label>
        {register && <div className="profile-fields"><ProfileFields /></div>}
        <button className="primary" disabled={busy}>{register ? 'Создать аккаунт' : 'Войти'}</button>
        <button type="button" className="text-button" disabled={busy} onClick={() => {
          setRegister(!register); setError(''); setPassword('');
        }}>{register ? 'Вернуться ко входу' : 'Зарегистрироваться'}</button>
      </form>
    </main>
  </div>;
}

function CompleteProfile({ onSaved, onLogout }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      onSaved(await api('/auth/profile', { method: 'POST', body }));
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="auth-page">
    <div className="auth-cover"><Brand /><p>Бронирование<br />путёвок</p></div>
    <main className="auth-main"><form className="auth-form" onSubmit={submit}>
      <h1>Заполните профиль</h1>
      <p className="hint">ФИО и телефон будут указаны в заявке для турагентства.</p>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="profile-fields"><ProfileFields /></div>
      <button className="primary" disabled={busy}>Сохранить</button>
      <button className="text-button" type="button" disabled={busy} onClick={onLogout}>Выйти</button>
    </form></main>
  </div>;
}

function AccountMenu({ account, onLogout }) {
  return <div className="account-menu">
    <strong>{account.login}</strong>
    <span>{account.role === 'admin' ? 'Администратор' : 'Клиент'}</span>
    <button className="text-button" onClick={onLogout}>Выйти</button>
  </div>;
}

const statuses = { pending: 'На рассмотрении', confirmed: 'Подтверждена', rejected: 'Отклонена' };
const shortDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' });

function BookingList({ admin = false, onChange }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api('/bookings', { signal: controller.signal }).then(setRows).catch(error => {
      if (error.name !== 'AbortError') setError(error.message);
    });
    return () => controller.abort();
  }, [version]);

  async function change(row, status) {
    if (!status && !window.confirm('Удалить заявку №' + row.id + '?')) return;
    setError('');
    setBusy(true);
    try {
      const result = await api('/bookings/' + row.id, status
        ? { method: 'PATCH', body: { status } } : { method: 'DELETE' });
      setRows(current => status ? current.map(item => item.id === row.id ? { ...item, ...result } : item)
        : current.filter(item => item.id !== row.id));
      onChange?.();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <header className="page-header"><h1>{admin ? 'Заявки на путёвки' : 'Мои бронирования'}</h1>
      <button className="secondary" disabled={busy} onClick={() => { setError(''); setVersion(current => current + 1); }}>Обновить</button>
    </header>
    {error && <p className="alert" role="alert">{error}</p>}
    {rows === null ? (!error && <p role="status">Загрузка заявок…</p>) : (
      <section className="panel table-scroll"><table>
        <thead><tr><th>№</th>{admin && <th>Клиент</th>}<th>Путёвка</th><th>Заезд</th><th>Стоимость</th><th>Статус</th><th>Договор</th>{admin && <th>Действия</th>}</tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.id}>
            <td>{row.id}</td>{admin && <td>{row.surname ? [row.surname, row.name, row.patronymic].join(' ') : row.login}
              <span className="client-phone">{row.number_phone || 'Профиль не заполнен'}</span></td>}
            <td>{row.h_name || 'Путёвка №' + row.voucher_id}</td>
            <td>{shortDate.format(new Date(row.arrival + 'T00:00:00'))}</td><td>{price(row.price)}</td>
            <td><span className={'status ' + row.status}>{statuses[row.status]}</span></td>
            <td>{row.contract_id ? '№ ' + row.contract_id : '—'}</td>
            {admin && <td className="actions">
              {row.status === 'pending' && <>
                <button className="text-button" disabled={busy} onClick={() => change(row, 'confirmed')}>Подтвердить</button>
                <button className="text-button" disabled={busy} onClick={() => change(row, 'rejected')}>Отклонить</button>
              </>}
              {row.status === 'confirmed' && !row.contract_id && row.surname &&
                <button className="text-button" disabled={busy} onClick={() => change(row, 'confirmed')}>Оформить договор</button>}
              <button className="text-button danger" disabled={busy} onClick={() => change(row)}>Удалить</button>
            </td>}
          </tr>)}
          {!rows.length && <tr><td className="empty" colSpan={admin ? 8 : 6}>Заявок пока нет.</td></tr>}
        </tbody>
      </table></section>
    )}
  </>;
}

function TravelDetailsForm({ onSaved, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      onSaved(await api('/auth/travel-details', { method: 'PUT', body }));
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <form className="panel travel-details" onSubmit={save}>
    <h2>Данные для бронирования</h2>
    <p className="hint">Укажи адрес и паспортные данные для оформления договора. Их нужно заполнить один раз.</p>
    <div className="fields">
      <label>Адрес<input required name="c_adress" autoComplete="street-address" maxLength={100} /></label>
      <label>Кем выдан паспорт<input required name="other" maxLength={50} /></label>
      <label>Серия паспорта<input required name="series_of_passport" inputMode="numeric"
        pattern="[0-9]{4}" maxLength={4} title="4 цифры" /></label>
      <label>Номер паспорта<input required name="number_of_passport" inputMode="numeric"
        pattern="[0-9]{6}" maxLength={6} title="6 цифр" /></label>
    </div>
    {error && <p className="alert" role="alert">{error}</p>}
    <div className="dialog-footer">
      <button className="secondary" type="button" disabled={busy} onClick={onCancel}>Отмена</button>
      <button className="primary" disabled={busy}>{busy ? 'Сохранение…' : 'Сохранить данные'}</button>
    </div>
  </form>;
}

function Catalog({ account, onDetailsSaved, onBooked }) {
  const [rows, setRows] = useState(null);
  const [selected, setSelected] = useState(null);
  const [arrival, setArrival] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api('/catalog', { signal: controller.signal }).then(setRows).catch(error => {
      if (error.name !== 'AbortError') setError(error.message);
    });
    return () => controller.abort();
  }, [version]);

  async function book(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/bookings', { method: 'POST', body: { voucherId: selected.ID_voucher, arrival } });
      onBooked();
    } catch (error) {
      setError(error.message);
      setBusy(false);
    }
  }

  return <>
    <header className="page-header"><h1>Путёвки</h1>
      {!account.hasTravelDetails && !detailsOpen && <button className="secondary" onClick={() => setDetailsOpen(true)}>
        Заполнить данные для бронирования
      </button>}
    </header>
    {error && <p className="alert" role="alert">{error}</p>}
    {rows === null && (error ? <button className="secondary" onClick={() => {
      setError(''); setVersion(current => current + 1);
    }}>Повторить</button> : <p role="status">Загрузка путёвок…</p>)}
    {!account.hasTravelDetails && detailsOpen && <TravelDetailsForm
      onSaved={updated => { onDetailsSaved(updated); setDetailsOpen(false); }}
      onCancel={() => { setSelected(null); setDetailsOpen(false); }} />}
    {selected && account.hasTravelDetails && <form className="panel booking-form" onSubmit={book}>
      <h2>{selected.h_name || 'Путёвка №' + selected.ID_voucher}</h2>
      <label>Дата заезда<input required type="date" min={new Date().toISOString().slice(0, 10)}
        value={arrival} onChange={event => setArrival(event.target.value)} /></label>
      <button className="primary" disabled={busy}>Отправить заявку</button>
      <button className="secondary" type="button" disabled={busy} onClick={() => { setSelected(null); setError(''); }}>Отмена</button>
    </form>}
    {rows?.length === 0 && <p>Путёвок пока нет.</p>}
    <div className="voucher-grid">{rows?.map(row => <article className="panel voucher-card" key={row.ID_voucher}>
      <div className="voucher-place"><span>{row.country || 'Путёвка'}</span><span>{row.category}</span></div>
      <h2>{row.h_name || 'Путёвка №' + row.ID_voucher}</h2>
      <p>{[row.recreation, row.length_of_stay].filter(Boolean).join(' · ')}</p>
      <div className="voucher-footer"><strong>{price(row.v_cost)}</strong>
        <button className="primary" disabled={busy} onClick={() => {
          setSelected(row); setArrival(''); setError(''); window.scrollTo(0, 0);
          if (!account.hasTravelDetails) setDetailsOpen(true);
        }}>Забронировать</button></div>
    </article>)}</div>
  </>;
}

function ClientPanel({ account, onAccountUpdate, onLogout }) {
  const [page, setPage] = useState('catalog');
  const [notice, setNotice] = useState(false);
  return <div className="layout">
    <aside className="sidebar"><Brand />
      <nav aria-label="Разделы">
        <button className={page === 'catalog' ? 'selected' : ''} onClick={() => { setNotice(false); setPage('catalog'); }}>
          <span aria-hidden="true">◇</span>Путёвки
        </button>
        <button className={page === 'bookings' ? 'selected' : ''} onClick={() => setPage('bookings')}>
          <span aria-hidden="true">▤</span>Мои бронирования
        </button>
      </nav><AccountMenu account={account} onLogout={onLogout} />
    </aside>
    <main>{page === 'catalog' ? <Catalog account={account} onDetailsSaved={onAccountUpdate}
      onBooked={() => { setNotice(true); setPage('bookings'); }} /> : <>
      {notice && <p className="notice" role="status">Заявка отправлена администратору.</p>}
      <BookingList />
    </>}</main>
  </div>;
}

function App() {
  const [account, setAccount] = useState(null);
  const [checking, setChecking] = useState(() => Boolean(sessionStorage.getItem(sessionKey)));
  const [logoutError, setLogoutError] = useState('');

  useEffect(() => {
    function clearSession() {
      sessionStorage.removeItem(sessionKey);
      setAccount(null);
      setLogoutError('');
    }
    window.addEventListener('session-expired', clearSession);
    const controller = new AbortController();
    if (sessionStorage.getItem(sessionKey)) {
      api('/auth/me', { signal: controller.signal }).then(setAccount).catch(error => {
        if (error.name !== 'AbortError') clearSession();
      }).finally(() => { if (!controller.signal.aborted) setChecking(false); });
    }
    return () => {
      controller.abort();
      window.removeEventListener('session-expired', clearSession);
    };
  }, []);

  function login(session) {
    sessionStorage.setItem(sessionKey, session.token);
    setAccount(session.account);
  }

  async function logout() {
    setLogoutError('');
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch (error) {
      if (error.status !== 401) {
        setLogoutError(error.message);
        return;
      }
    }
    sessionStorage.removeItem(sessionKey);
    setAccount(null);
  }

  if (checking) return <main><p role="status">Проверка сессии…</p></main>;
  if (!account) return <AuthScreen onLogin={login} />;
  return <>
    {logoutError && <p className="alert session-alert" role="alert">{logoutError}</p>}
    {account.role === 'admin' ? <AdminPanel account={account} onLogout={logout} />
      : account.hasProfile ? <ClientPanel account={account} onAccountUpdate={setAccount} onLogout={logout} />
        : <CompleteProfile onSaved={setAccount} onLogout={logout} />}
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
