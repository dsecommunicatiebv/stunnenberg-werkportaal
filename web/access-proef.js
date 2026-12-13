'use strict';

const statusText = document.getElementById('proef-status');
const form = document.getElementById('proef-zoeken');
const results = document.getElementById('proef-resultaten');
const detail = document.getElementById('proef-detail');

async function load(path) {
  const response = await fetch('/api/access-preview' + path);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function section(title, rows) {
  const heading = document.createElement('h3');
  heading.textContent = title;
  const list = document.createElement('ul');
  for (const text of rows.length ? rows : ['Geen in deze proef.']) {
    const item = document.createElement('li');
    item.textContent = text;
    list.append(item);
  }
  detail.append(heading, list);
}

async function showCustomer(number) {
  try {
    const {customer, contacts, addresses} = await load('/customer?' + new URLSearchParams({number}));
    const heading = document.createElement('h2');
    heading.textContent = customer.name + ' · ' + customer.number;
    detail.replaceChildren(heading);
    section('Factuuradres', [[customer.street, customer.postcode, customer.city].filter(Boolean).join(' · ')].filter(Boolean));
    section('Contacten', contacts.map(row => [row.name, row.email, row.phone].filter(Boolean).join(' · ') || 'Contact ' + row.number));
    section('Verzendadressen', addresses.map(row => [row.name, row.street, row.postcode, row.city].filter(Boolean).join(' · ') || 'Adres ' + row.number));
    detail.hidden = false;
  } catch (error) {
    statusText.textContent = error.message;
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  detail.hidden = true;
  results.replaceChildren();
  const q = document.getElementById('proef-vraag').value.trim();
  try {
    const data = await load('?' + new URLSearchParams({q}));
    for (const row of data.customers) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.textContent = [row.number, row.name, row.city].filter(Boolean).join(' · ');
      button.addEventListener('click', () => showCustomer(row.number));
      item.append(button);
      results.append(item);
    }
    statusText.textContent = data.total
      ? data.customers.length + ' van ' + data.total + ' klanten getoond.'
      : 'Geen klanten gevonden.';
  } catch (error) {
    statusText.textContent = error.message;
  }
});

load('').then(({counts, suppliers}) => {
  statusText.textContent = counts.customers + ' klanten, ' + counts.contacts + ' contacten en ' + counts.addresses + ' verzendadressen.';
  form.hidden = false;
  const list = document.getElementById('proef-leveranciers-lijst');
  for (const row of suppliers) {
    const item = document.createElement('li');
    item.textContent = row.name + ' · crediteurnummer ' + row.creditorNumber;
    list.append(item);
  }
  document.getElementById('proef-leveranciers').hidden = suppliers.length === 0;
}).catch(error => {
  statusText.textContent = error.message;
});
