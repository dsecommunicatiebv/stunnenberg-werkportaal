(() => {
  const login = document.getElementById('lookup-login');
  const panel = document.getElementById('lookup-panel');
  const search = document.getElementById('lookup-search');
  const results = document.getElementById('lookup-results');
  const status = document.getElementById('lookup-status');
  const logout = document.getElementById('lookup-logout');
  let generation = 0;

  async function api(path, body) {
    const response = await fetch('/api/' + path, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...(body && {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)})
    });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error || 'De gegevens zijn niet beschikbaar.'), {status: response.status});
    return data;
  }

  function showError(error) {
    status.textContent = error.message;
    if (error.status === 401 || error.status === 403) {
      results.replaceChildren();
      panel.hidden = true;
      login.hidden = false;
    }
  }

  async function checkSession() {
    const session = await api('montage/session');
    logout.hidden = !session.personnelSession;
    login.hidden = true;
    panel.hidden = false;
    status.textContent = '';
  }

  function add(tag, text, parent = results) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }

  function card(title) {
    const section = add('section', '');
    section.className = 'card';
    add('h2', title, section);
    return section;
  }

  function showContact(parent, person) {
    add('p', [person.street, [person.postalCode, person.city].filter(Boolean).join(' ')].filter(Boolean).join(' · '), parent);
    for (const [field, scheme] of [['phone', 'tel:'], ['mobile', 'tel:'], ['email', 'mailto:']]) {
      if (!person[field]) continue;
      const link = add('a', person[field], parent);
      link.className = 'action';
      link.href = field === 'email' ? MailRouting.mailto({to: person[field]}) : scheme + encodeURIComponent(person[field]);
    }
  }

  async function showCustomer(number) {
    const current = ++generation;
    status.textContent = 'Klant ophalen…';
    try {
      const {customer, contacts, addresses} = await api('montage/customer?number=' + encodeURIComponent(number));
      if (current !== generation) return;
      results.replaceChildren();
      showContact(card(customer.name + ' · ' + customer.number), customer);
      for (const person of contacts) showContact(card(person.name), person);
      for (const address of addresses) showContact(card(address.name || 'Adres'), address);
      status.textContent = '';
    } catch (error) {
      if (current === generation) showError(error);
    }
  }

  login.addEventListener('submit', async event => {
    event.preventDefault();
    const button = login.querySelector('button');
    button.disabled = true;
    try {
      await api('personnel/login', Object.fromEntries(new FormData(login)));
      await checkSession();
      search.elements.value.focus();
    } catch (error) {
      showError(error);
    } finally {
      login.elements.pin.value = '';
      button.disabled = false;
    }
  });

  search.addEventListener('submit', async event => {
    event.preventDefault();
    const current = ++generation;
    const value = search.elements.value.value.trim();
    const order = search.elements.kind.value === 'order';
    results.replaceChildren();
    if (order ? !/^[1-9][0-9]{0,9}$/.test(value) : value.length < 2) {
      status.textContent = order ? 'Vul een geldig ordernummer in.' : 'Vul minimaal twee tekens in.';
      return;
    }
    status.textContent = 'Zoeken…';
    try {
      const data = await api(order ? 'montage/order?number=' + encodeURIComponent(value) : 'montage/customers?q=' + encodeURIComponent(value));
      if (current !== generation) return;
      if (order) {
        for (const group of data.groups) {
          const section = card(group.number + ' · ' + group.client);
          if (group.description) add('p', group.description, section);
          for (const line of group.lines) {
            add('p', [line.subject, line.qty, line.format, line.material, line.kenteken].filter(Boolean).join(' · '), section);
          }
          if (group.customerNumber) {
            const button = add('button', 'Klantgegevens', section);
            button.addEventListener('click', () => void showCustomer(group.customerNumber));
          }
        }
        status.textContent = data.centralAvailable
          ? (data.groups.length ? '' : 'Geen order gevonden.')
          : (data.groups.length ? 'Centrale orders zijn tijdelijk niet beschikbaar.' : 'Geen order gevonden in de export. Centrale orders zijn tijdelijk niet beschikbaar.');
      } else {
        for (const customer of data.customers) {
          const button = add('button', [customer.name, customer.number, customer.city].filter(Boolean).join(' · '));
          button.className = 'order-choice';
          button.addEventListener('click', () => void showCustomer(customer.number));
        }
        status.textContent = data.customers.length ? '' : 'Geen klant gevonden.';
      }
    } catch (error) {
      if (current === generation) showError(error);
    }
  });

  logout.addEventListener('click', async () => {
    ++generation;
    logout.disabled = true;
    try {
      await api('personnel/logout', {});
      results.replaceChildren();
      search.reset();
      panel.hidden = true;
      login.hidden = false;
      status.textContent = 'Personeelsessie gesloten.';
      login.elements.username.focus();
    } catch (error) {
      showError(error);
    } finally {
      logout.disabled = false;
    }
  });

  void checkSession().catch(showError);
})();
