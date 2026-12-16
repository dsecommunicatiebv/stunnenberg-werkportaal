"""Build the Werkportaal order read model from an already verified MDB export."""
import argparse
import collections
import gzip
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('export', type=Path)
    parser.add_argument('run')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    manifest = json.loads((args.export / 'manifest.json').read_text())
    tables = {entry['name']: (index, entry) for index, entry in enumerate(manifest)}

    def rows(name):
        index, entry = tables[name]
        columns = [column.casefold() for column in entry['columns']]
        for chunk in range(entry['chunks']):
            for values in json.loads((args.export / f'{index}-{chunk}.json').read_text()):
                if len(values) != len(columns):
                    raise ValueError(f'Column count mismatch in {name}')
                yield dict(zip(columns, values))

    def text(value):
        return str(value).strip() if value is not None else ''

    def number(value):
        return str(value) if isinstance(value, int) and not isinstance(value, bool) and value > 0 else '0'

    def money(value):
        return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None

    routes = {'belettering': 'Belettering', 'drij': 'Drukwerk'}
    groups = {}
    counts = collections.Counter()
    for route_id, route in routes.items():
        headers = f't_{route_id}_orders'
        for raw in rows(headers):
            order_id, order_number = number(raw['orderid']), number(raw['ordernummer'])
            key = f'access:102:{route_id}:{order_id}'
            if order_id == '0' or key in groups:
                raise ValueError(f'Invalid or duplicate order ID in {headers}')
            source = {
                'sourceTable': headers, 'sourceOrderId': order_id,
                'status': text(raw.get('status')), 'invoice': number(raw.get('factuurnummer')),
                'orderDate': text(raw.get('orderdatum') or raw.get('datum_in')),
                'quoteNumber': number(raw.get('offertenummer')), 'po': text(raw.get('ponummer')),
                'reference': text(raw.get('referentieklant')),
                'generalDescription': text(raw.get('algemene_omschrijving')),
                'client': text(raw.get('klantnaam')), 'orderContact': text(raw.get('contactpersoon')),
                'billingName': text(raw.get('factuurnaam')), 'billingAddress': text(raw.get('factuuradres')),
                'billingCity': text(raw.get('factuurpcdplaats')), 'billingCountry': text(raw.get('factuurland')),
                'executionAddress': text(raw.get('uitvoeringsadres')), 'executionCity': text(raw.get('uitvoeringsplaats')),
            }
            folders = {key: text(raw.get(field)) for key, field in (
                ('supplied', 'locaangeleverd'), ('photos', 'locfotos'), ('design', 'locontwerp'), ('proofs', 'locproeven')
            ) if text(raw.get(field))}
            group = {'key': key, 'orderId': order_id, 'number': order_number, 'route': route,
                     'description': source['generalDescription'], 'client': source['client'],
                     'customerNumber': int(number(raw.get('klantnummer'))), 'sources': [source],
                     'lines': [], 'referenceTotal': money(raw.get('orderbedrag')), 'projectFolders': folders}
            groups[key] = group
            counts['orderHeads'] += 1
            counts['projectReferences'] += len(folders)
        line_index = {}
        for raw in rows(f't_{route_id}_orderregels'):
            order_id, line_id = number(raw['orderid']), number(raw['orderregelid'])
            order_number = number(raw['ordernummer'])
            key = f'access:102:{route_id}:{order_id}'
            group = groups.get(key)
            if group and group['number'] not in ('0', order_number) and order_number != '0':
                group, key = None, f'{key}:order:{order_number}'
            if group is None:
                group = groups.setdefault(key, {
                    'key': key, 'orderId': order_id, 'number': order_number, 'route': route,
                    'description': '', 'client': '', 'customerNumber': 0, 'sources': [], 'lines': [],
                    'referenceTotal': None, 'missingHead': True, 'partial': True,
                })
                counts['unmatchedLines'] += 1
            if line_id == '0' or line_id in line_index:
                raise ValueError(f'Invalid or duplicate order line ID for {route}')
            order = {
                'id': f'{key}:orderregel:{line_id}', 'sourceOrderregelId': line_id,
                'sourceOrderId': order_id, 'sourceOrderNumber': order_number, 'orderNumber': group['number'],
                'client': group['client'], 'customerNumber': group['customerNumber'], 'route': route,
                'subject': text(raw.get('orderregelomschrijving')), 'description': text(raw.get('orderregelmemo')),
                'lineNumber': raw.get('volgnr'), 'qty': raw.get('aantal', raw.get('oplage')),
                'format': '', 'status': text(raw.get('status')), 'invoice': number(raw.get('factuurnummer')),
                'price': money(raw.get('orderregelbedrag')), 'due': text(raw.get('gewenste_leverdatum')),
                'kenteken': text(raw.get('kenteken')), 'chassisnummer': text(raw.get('chassisnummer')),
                'meldcode': text(raw.get('meldcode')), 'contractnummer': text(raw.get('contractnummer')),
            }
            group['lines'].append({'id': line_id, 'order': order, 'activities': []})
            line_index[line_id] = order
            counts['orderLines'] += 1
        for raw in rows(f't_{route_id}_artikelen'):
            line = line_index.get(number(raw.get('orderregelid')))
            if not line or line['sourceOrderId'] != number(raw.get('orderid')):
                counts['unmatchedArticles'] += 1
                continue
            line.setdefault('accessDetails', []).append({
                'sourceTable': f't_{route_id}_artikelen', 'data': {
                    key: raw[key] for key in ('artikelnummer', 'artikel_omschrijving', 'werksoort', 'artikelkosten', 'tijd')
                    if raw.get(key) is not None
                }
            })
            counts['linkedArticles'] += 1
    for raw in rows('t_facturen'):
        kind = {'belettering': 'belettering', 'drukwerk': 'drij'}.get(text(raw.get('werksoort')).casefold())
        if kind is None:
            continue
        order_id, order_number = number(raw['orderid']), number(raw['ordernummer'])
        key = f'access:102:{kind}:{order_id}'
        group = groups.get(key)
        if not group or group['number'] != order_number:
            if order_number == '0':
                continue
            invoice_key = f'access:102:{kind}:facturen:{order_number}'
            group = groups.setdefault(invoice_key, {
                'key': invoice_key, 'orderId': order_id, 'number': order_number, 'route': routes[kind],
                'description': text(raw.get('algemene_omschrijving')), 'client': text(raw.get('klantnaam')),
                'customerNumber': int(number(raw.get('klantnummer'))), 'sources': [], 'lines': [],
                'referenceTotal': None, 'missingHead': True, 'partial': True,
            })
        group['sources'].append({
            'sourceTable': 't_facturen', 'invoice': number(raw.get('factuurnummer')),
            'invoiceAmount': money(raw.get('exbtw')), 'invoiceDate': text(raw.get('factuurdatum')),
            'status': text(raw.get('status')), 'generalDescription': text(raw.get('algemene_omschrijving')),
            'po': text(raw.get('ponummer')), 'reference': text(raw.get('referentieklant')),
        })
    for group in groups.values():
        group['lines'].sort(key=lambda line: (line['order']['lineNumber'] or 0, int(line['id'])))
        if not group['description']:
            group['description'] = next((line['order']['subject'] for line in group['lines'] if line['order']['subject']), '')
    payload = {'source': 'MDB 102', 'sourceRun': args.run, 'groups': list(groups.values()), 'report': counts}
    plain = json.dumps(payload, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    compressed = gzip.compress(plain, mtime=0)
    if len(plain) > 64 * 1024 * 1024 or len(compressed) > 11_995_392:
        raise ValueError('Order projection exceeds the application snapshot limit')
    args.output.write_bytes(compressed)
    print(json.dumps({**counts, 'groups': len(groups), 'compressedBytes': len(compressed), 'plainBytes': len(plain)}))


if __name__ == '__main__':
    main()
