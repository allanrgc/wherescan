from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import requests
import os
import json
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__, static_folder='frontend', static_url_path='')
CORS(app)

RAPIDAPI_KEY = os.environ.get('RAPIDAPI_KEY')

# ===== DUAS APIs configuradas =====
# 1) Sky Scrapper (Skyscanner) - dados melhores, quota limitada
SKY_HOST = "sky-scrapper.p.rapidapi.com"
SKY_HEADERS = {"x-rapidapi-key": RAPIDAPI_KEY, "x-rapidapi-host": SKY_HOST}

# 2) Fly Scraper (fallback) - mais quota, menos low-cost
FLY_HOST = "fly-scraper.p.rapidapi.com"
FLY_HEADERS = {"x-rapidapi-key": RAPIDAPI_KEY, "x-rapidapi-host": FLY_HOST}

# ===== Auto-complete: aeroportos locais =====
AIRPORTS = []
# Tenta carregar o JSON local para poupar API
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
airports_file = os.path.join(BASE_DIR, 'airports.json')

if os.path.exists(airports_file):
    try:
        with open(airports_file, 'r', encoding='utf-8') as f:
            AIRPORTS = json.load(f)
        print(f"[OK] {len(AIRPORTS)} aeroportos carregados de: {airports_file}")
    except Exception as e:
        print(f"[ERROR] Falha ao ler airports.json: {e}")
else:
    print(f"[WARN] airports.json NÃO ENCONTRADO em: {airports_file}")


@app.route('/')
def serve_index():
    return send_from_directory('frontend', 'index.html')

@app.route('/<path:path>')
def serve_static(path):
    return send_from_directory('frontend', path)


# ===== AIRPORT SEARCH (local + Sky Scrapper fallback) =====
@app.route('/api/airports', methods=['GET'])
def get_airports():
    query = request.args.get('query', '').strip().lower()
    if len(query) < 2:
        return jsonify({"data": []})

    # 1. Busca local primeiro (sempre funciona, sem gastar API)
    results = []
    for ap in AIRPORTS:
        name = (ap.get('name', '') or '').lower()
        city = (ap.get('city', '') or '').lower()
        country = (ap.get('country', '') or '').lower()
        iata = (ap.get('iata', '') or '').lower()

        if query in name or query in city or query in iata or query in country:
            results.append({
                "skyId": ap.get('iata', ''),
                "entityId": "",
                "presentation": {
                    "title": f"{ap.get('name', '')} ({ap.get('iata', '')})",
                    "suggestionTitle": f"{ap.get('city', '')}, {ap.get('country', '')} - {ap.get('name', '')} ({ap.get('iata', '')})"
                }
            })
        if len(results) >= 8:
            break

    # 2. Se local achou, retorna sem gastar API
    if results:
        return jsonify({"status": True, "data": results})

    # 3. Se não achou local, tenta Sky Scrapper
    try:
        res = requests.get(f"https://{SKY_HOST}/api/v1/flights/searchAirport",
            headers=SKY_HEADERS, params={"query": query, "locale": "en-US"}, timeout=5)
        if res.status_code == 200:
            data = res.json().get('data', [])
            airports_api = []
            for item in data[:8]:
                airports_api.append({
                    "skyId": item.get('skyId', ''),
                    "entityId": item.get('entityId', ''),
                    "presentation": {
                        "title": item.get('presentation', {}).get('title', ''),
                        "suggestionTitle": item.get('presentation', {}).get('suggestionTitle', '')
                    }
                })
            return jsonify({"status": True, "data": airports_api})
    except Exception:
        pass

    return jsonify({"status": True, "data": []})


# ===== FLIGHT SEARCH — Tenta Sky Scrapper, fallback para Fly Scraper =====
@app.route('/api/search', methods=['POST'])
def search_flights():
    data = request.json
    origin_sky = data.get('originSkyId', '')
    dest_sky = data.get('destinationSkyId', '')
    origin_entity = data.get('originEntityId', '')
    dest_entity = data.get('destinationEntityId', '')
    date = data.get('date')
    return_date = data.get('returnDate')
    adults = data.get('adults', 1)

    if not origin_sky or not dest_sky or not date:
        return jsonify({"error": "Parâmetros incompletos."}), 400

    # ---------- Tentativa 1: Sky Scrapper ----------
    flights_data = _search_sky_scrapper(origin_sky, dest_sky, origin_entity, dest_entity, date, return_date, adults)

    # ---------- Tentativa 2: Fly Scraper (fallback) ----------
    if not flights_data:
        print(f"[FALLBACK] Sky Scrapper falhou, tentando fly-scraper para {origin_sky}->{dest_sky}")
        flights_data = _search_fly_scraper(origin_sky, dest_sky, date, return_date, adults)

    if flights_data:
        return jsonify({
            "status": "success",
            "total": len(flights_data),
            "origin": origin_sky,
            "destination": dest_sky,
            "date": date,
            "data": flights_data
        })
    else:
        return jsonify({
            "status": "success",
            "total": 0,
            "origin": origin_sky,
            "destination": dest_sky,
            "date": date,
            "data": [],
            "error": "Nenhum voo encontrado. A API pode estar temporariamente indisponível ou sem resultados para essa rota."
        })


def _search_sky_scrapper(origin_sky, dest_sky, origin_entity, dest_entity, date, return_date, adults):
    """Busca via Sky Scrapper (Skyscanner data)."""
    try:
        params = {
            "originSkyId": origin_sky,
            "destinationSkyId": dest_sky,
            "originEntityId": origin_entity or "",
            "destinationEntityId": dest_entity or "",
            "date": date,
            "cabinClass": "economy",
            "adults": str(adults),
            "sortBy": "price_high",
            "currency": "EUR",
            "market": "pt-BR",
            "countryCode": "BR"
        }
        if return_date:
            params["returnDate"] = return_date

        res = requests.get(f"https://{SKY_HOST}/api/v2/flights/searchFlightsComplete",
                          headers=SKY_HEADERS, params=params, timeout=25)

        if res.status_code == 200:
            result = res.json()
            return _parse_sky_itineraries(result.get('data', {}).get('itineraries', []))
        else:
            print(f"[SKY] Status {res.status_code}: {res.text[:150]}")
            return None
    except Exception as e:
        print(f"[SKY] Erro: {e}")
        return None


def _search_fly_scraper(origin_sky, dest_sky, date, return_date, adults):
    """Busca via Fly Scraper (fallback)."""
    try:
        params = {
            "originSkyId": origin_sky,
            "destinationSkyId": dest_sky,
            "date": date,
            "cabinClass": "economy",
            "adults": str(adults),
            "currency": "EUR"
        }
        if return_date:
            params["returnDate"] = return_date

        res = requests.get(f"https://{FLY_HOST}/v2/flights/search-roundtrip",
                          headers=FLY_HEADERS, params=params, timeout=25)

        if res.status_code == 200:
            result = res.json()
            return _parse_sky_itineraries(result.get('data', {}).get('itineraries', []))
        else:
            print(f"[FLY] Status {res.status_code}: {res.text[:150]}")
            return None
    except Exception as e:
        print(f"[FLY] Erro: {e}")
        return None


def _parse_sky_itineraries(itineraries):
    """Parse itinerários (formato comum entre Sky Scrapper e Fly Scraper)."""
    if not itineraries:
        return None
    flights = []
    for index, flight in enumerate(itineraries):
        try:
            price_raw = flight.get('price', {}).get('raw', 0)
            price_formatted = flight.get('price', {}).get('formatted', '')
            leg = flight['legs'][0]
            carriers = leg.get('carriers', {}).get('marketing', [{}])
            cia = carriers[0].get('name', 'Desconhecida') if carriers else 'Desconhecida'
            logo = carriers[0].get('logoUrl', '') if carriers else ''
            duracao = leg.get('durationInMinutes', 0)
            escalas = leg.get('stopCount', 0)
            dep = leg.get('departure', '')
            arr = leg.get('arrival', '')
            origin_name = leg.get('origin', {}).get('name', '')
            origin_code = leg.get('origin', {}).get('displayCode', '')
            dest_name = leg.get('destination', {}).get('name', '')
            dest_code = leg.get('destination', {}).get('displayCode', '')

            dur_volta = 0
            esc_volta = 0
            if len(flight['legs']) > 1:
                dur_volta = flight['legs'][1].get('durationInMinutes', 0)
                esc_volta = flight['legs'][1].get('stopCount', 0)

            flights.append({
                'id': f'flight_{index}',
                'price': price_raw,
                'price_formatted': price_formatted,
                'airline': cia,
                'airline_logo': logo,
                'duration_total': duracao + dur_volta,
                'duration_outbound': duracao,
                'stops_outbound': escalas,
                'stops_return': esc_volta,
                'departure': dep,
                'arrival': arr,
                'origin_airport': f"{origin_name} ({origin_code})" if origin_name else '',
                'dest_airport': f"{dest_name} ({dest_code})" if dest_name else ''
            })
        except Exception:
            continue

    return sorted(flights, key=lambda x: x['price']) if flights else None


# ===== PERIOD SCAN =====
@app.route('/api/scan', methods=['POST'])
def scan_period():
    from datetime import datetime, timedelta
    import time as _time

    data = request.json
    origin_sky = data.get('originSkyId', '')
    dest_sky = data.get('destinationSkyId', '')
    origin_entity = data.get('originEntityId', '')
    dest_entity = data.get('destinationEntityId', '')
    adults = data.get('adults', 1)
    months = data.get('months', 1)

    if not origin_sky or not dest_sky:
        return jsonify({"error": "Origem e destino são obrigatórios."}), 400

    today = datetime.now()
    start_date = today + timedelta(days=1)
    end_date = today + timedelta(days=30 * months)

    step_days = {1: 3, 2: 5, 3: 7}.get(months, 10)

    dates = []
    current = start_date
    while current <= end_date:
        dates.append(current.strftime('%Y-%m-%d'))
        current += timedelta(days=step_days)

    results = []
    for date_str in dates:
        best = _cheapest_for_date(origin_sky, dest_sky, origin_entity, dest_entity, date_str, adults)
        if best:
            results.append(best)
        _time.sleep(0.5)

    results = sorted(results, key=lambda x: x['price'])

    return jsonify({
        "status": "success",
        "period_months": months,
        "dates_scanned": len(dates),
        "results_found": len(results),
        "origin": origin_sky,
        "destination": dest_sky,
        "data": results
    })


def _cheapest_for_date(origin_sky, dest_sky, origin_entity, dest_entity, date_str, adults):
    """Acha o voo mais barato para uma data. Tenta Sky Scrapper, fallback Fly Scraper."""
    # Tenta Sky Scrapper
    flights = _search_sky_scrapper(origin_sky, dest_sky, origin_entity, dest_entity, date_str, None, adults)
    # Fallback
    if not flights:
        flights = _search_fly_scraper(origin_sky, dest_sky, date_str, None, adults)

    if flights:
        best = flights[0]  # já vem sorted por preço
        return {
            'date': date_str,
            'price': best['price'],
            'price_formatted': best['price_formatted'],
            'airline': best['airline'],
            'duration': best['duration_total'],
            'stops': best['stops_outbound']
        }
    return None


if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)
