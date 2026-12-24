#!/usr/bin/env python3
"""Fills Wayfare's own database on the emulator with a sample guest journal (no account, no real people).
usage: seed.py wayfare.db RKStorage"""
import json, math, sqlite3, sys, uuid
from datetime import datetime, timedelta, timezone

DB, KV = sys.argv[1], sys.argv[2]
IST = timezone(timedelta(hours=5, minutes=30))
HOME = 'file:///data/user/0/app.ariyoo.wayfare/files'
NOW = datetime.now(IST)
db = sqlite3.connect(DB)
seq = [0]
uid = lambda s: str(uuid.uuid5(uuid.NAMESPACE_URL, 'wayfare-sample/' + s))


def stamp():
    seq[0] += 1
    return (datetime(2026, 1, 5, tzinfo=timezone.utc) + timedelta(minutes=seq[0])).strftime('%Y-%m-%dT%H:%M:%S.000Z')


def iso(day, hm):
    d = datetime.strptime(f'{day} {hm}', '%Y-%m-%d %H:%M').replace(tzinfo=IST)
    return d.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')


def add(table, **row):
    cols = ','.join(row)
    db.execute(f"INSERT INTO {table} ({cols}) VALUES ({','.join('?' * len(row))})", list(row.values()))


def trip(key, title, kind, dest, a, b, status, cover, lat, lng, comp=None, budget=None, currency='INR', notes=None):
    add('trips', id=uid(key), title=title, trip_type=kind, destination=dest, starts_on=a, ends_on=b, visibility='private',
        companions=comp, status=status, notes=notes, sync_status='pending', updated_at=stamp(), currency=currency,
        budget_total=budget, dest_lat=lat, dest_lng=lng, cover_uri=f'{HOME}/covers/{cover}.jpg' if cover else None, crew_count=0)
    return uid(key)


def moment(t, day, hm, body, mood=None, place=None, wx=None, at=None, photos=(), region=None, cc='IN'):
    e = uid(f'{t}{day}{hm}')
    lat, lng, alt = at or (None, None, None)
    add('entries', id=e, trip_id=t, recorded_at=iso(day, hm), body=body, mood=mood, place_name=place, weather=wx,
        latitude=lat, longitude=lng, altitude_m=alt, region=region, country_code=cc if place else None,
        sync_status='pending', updated_at=stamp())
    for p in photos:
        add('entry_media', id=uid('media/' + p + e), trip_id=t, entry_id=e, local_uri=f'{HOME}/journal/{p}.jpg',
            storage_path=None, mime_type='image/jpeg', sync_status='pending', updated_at=stamp())
    return e


def spend(t, day, cat, amount, note, paid=None, split=(), entry=None):
    add('expenses', id=uid(f'{t}{day}{note}'), trip_id=t, category=cat, amount=amount, currency='INR', note=note, spent_on=day,
        paid_by=paid, split_with=json.dumps(list(split)), entry_id=entry, sync_status='pending', updated_at=stamp())


# ---- Ladakh, the full journey -------------------------------------------------
L = trip('ladakh', 'Ladakh, the long way round', 'road', 'Leh, Ladakh', '2026-09-12', '2026-09-19', 'completed', 'nubra',
         34.1642, 77.5848, 'Meera, Kabir', 60000)
La = 'Ladakh'
moment(L, '2026-09-12', '17:40', 'Landed in Leh and did nothing at all, on purpose. Butter tea, a slow walk, and then this light.',
       '😮 Wow', 'Leh', 'Partly cloudy, 16°C', (34.1642, 77.5848, 3500), ['leh_town'], La)
moment(L, '2026-09-13', '09:20', 'Five hundred steps up to Shanti Stupa. Counted every one of them.', '😅 Tough', 'Shanti Stupa', 'Clear, 14°C',
       (34.1737, 77.5746, 3609), ['shanti'], La)
moment(L, '2026-09-13', '15:10', 'Two rivers, two colours. The Zanskar runs into the Indus and they take a while to agree.', '😌 Calm', 'Sangam, Nimmu',
       'Clear, 21°C', (34.1660, 77.3330, 3130), ['sangam'], La)
k = moment(L, '2026-09-14', '11:25', 'Khardung La, 5,359 m. Cold hands, hot Maggi, the biggest grin.', '🥶 Cold', 'Khardung La', 'Snow, -2°C',
           (34.2787, 77.6047, 5359), [], La)
moment(L, '2026-09-14', '16:30', 'Diskit monastery, holding on to the side of the mountain.', '😌 Calm', 'Diskit', 'Clear, 19°C',
       (34.5415, 77.5600, 3144), ['diskit', 'maitreya'], La)
c = moment(L, '2026-09-15', '17:15', 'Two-humped camels in the dunes at Hunder. They were not impressed by us.', '😊 Great', 'Hunder', 'Clear, 20°C',
           (34.5850, 77.4730, 3100), ['camels'], La)
moment(L, '2026-09-16', '07:05', 'Not a breath of wind. The whole valley was in the water twice.', '🥹 Grateful', 'Nubra Valley', 'Clear, 9°C',
       (34.5600, 77.5164, 3100), ['nubra'], La)
moment(L, '2026-09-17', '10:40', 'Road to ourselves for an hour.', '🔥 Epic', 'Shyok road', 'Clear, 17°C', (34.3240, 78.0175, 3700), ['ladakh_road'], La)
moment(L, '2026-09-17', '16:20', 'First sight of Pangong. Nobody said a word for a full minute.', '😮 Wow', 'Pangong Tso', 'Clear, 12°C',
       (33.9614, 78.3914, 4225), ['pangong_blue', 'pangong_flags', 'pangong_shore', 'pangong_far'], La)
moment(L, '2026-09-19', '13:00', 'Back over Chang La and down to Leh. Already planning the next one.', '🥹 Grateful', 'Chang La', 'Cloudy, 3°C',
       (34.0471, 77.9304, 5360), [], La)

C3 = ('Me', 'Meera', 'Kabir')
spend(L, '2026-09-12', 'transport', 14200, 'Return flights to Leh')
spend(L, '2026-09-12', 'stay', 4800, 'Homestay in Leh, 2 nights', None, C3)
spend(L, '2026-09-13', 'permit', 1500, 'Inner line permits', 'Meera', C3)
spend(L, '2026-09-14', 'transport', 9000, 'Car and fuel, days 3 to 8', None, C3)
spend(L, '2026-09-14', 'food', 360, 'Maggi and tea at the top', None, (), k)
spend(L, '2026-09-15', 'stay', 5400, 'Camp in Hunder, 3 nights', 'Kabir', C3)
spend(L, '2026-09-15', 'activity', 1050, 'Camel ride', None, (), c)
spend(L, '2026-09-16', 'food', 1240, 'Dinner in Diskit', None, C3)
spend(L, '2026-09-17', 'stay', 3600, 'Cottage by the lake', None, C3)
spend(L, '2026-09-18', 'food', 1980, 'Thukpa, momos, more momos', 'Meera', C3)

R1 = [[77.584753,34.163745],[77.598999,34.187441],[77.593646,34.187921],[77.613345,34.202673],[77.61546,34.213695],[77.622873,34.205666],[77.617327,34.217152],[77.623169,34.216687],[77.614887,34.218875],[77.625465,34.227297],[77.615605,34.225751],[77.612689,34.237513],[77.615033,34.241343],[77.618111,34.231992],[77.619593,34.252691],[77.622825,34.246025],[77.621484,34.260462],[77.615211,34.264484],[77.627634,34.260422],[77.628939,34.243754],[77.627936,34.253681],[77.634835,34.256883],[77.632308,34.267788],[77.623899,34.266631],[77.604658,34.278708],[77.596213,34.284889],[77.595717,34.2928],[77.602029,34.292023],[77.599406,34.286056],[77.645978,34.3374],[77.643074,34.328907],[77.651457,34.335743],[77.663605,34.363567],[77.664829,34.347736],[77.668954,34.367219],[77.65601,34.374787],[77.668458,34.37284],[77.661655,34.375474],[77.668999,34.376111],[77.672958,34.387815],[77.656002,34.399079],[77.653707,34.416928],[77.674393,34.430423],[77.669449,34.434585],[77.671607,34.44146],[77.695064,34.438551],[77.697997,34.445012],[77.71701,34.448082],[77.723249,34.45422],[77.706987,34.47093],[77.712955,34.470901],[77.715797,34.478681],[77.707633,34.506989],[77.68698,34.527506],[77.644735,34.520973],[77.617093,34.534182],[77.582528,34.535854],[77.562329,34.54699],[77.559898,34.541824]]
R2 = [[77.559898,34.541824],[77.562316,34.546044],[77.543037,34.554356],[77.529705,34.550836],[77.516376,34.560101],[77.503797,34.561056],[77.469789,34.579199],[77.4728,34.584752]]
R3 = [[77.4728,34.584752],[77.471092,34.578284],[77.529705,34.550836],[77.543037,34.554356],[77.574198,34.54272],[77.578088,34.536917],[77.603348,34.532274],[77.617093,34.534182],[77.644501,34.521009],[77.686766,34.527552],[77.69833,34.519497],[77.715186,34.488039],[77.709386,34.492139],[77.715389,34.483216],[77.716266,34.465196],[77.727749,34.458234],[77.731152,34.447021],[77.735385,34.448394],[77.748809,34.436709],[77.760285,34.416143],[77.771149,34.4113],[77.784458,34.384833],[77.786878,34.352609],[77.803377,34.338659],[77.82839,34.331984],[77.831451,34.322265],[77.831668,34.332598],[77.86361,34.319426],[77.867963,34.313137],[77.892503,34.313671],[77.902827,34.307919],[77.93944,34.311494],[77.945611,34.305054],[77.953456,34.306665],[77.966245,34.300551],[77.97803,34.30313],[77.98729,34.316802],[78.008252,34.327185],[78.017511,34.324767],[78.012321,34.306205],[78.015737,34.302024],[78.039275,34.3012],[78.049843,34.294256],[78.063773,34.270608],[78.087582,34.257289],[78.104536,34.238648],[78.113258,34.218654],[78.136583,34.200784],[78.139942,34.171993],[78.148312,34.152702],[78.136067,34.143125],[78.118106,34.147196],[78.103429,34.141326],[78.102549,34.135929],[78.110733,34.128469],[78.101757,34.122397],[78.11221,34.107054]]
R4 = [[78.11221,34.107054],[78.151622,34.045488],[78.171529,34.035736],[78.1727,34.028345],[78.181398,34.022235],[78.198026,34.024202],[78.221476,34.040326],[78.229839,34.05772],[78.240283,34.059826],[78.248568,34.047611],[78.261095,34.044208],[78.289918,34.012816],[78.330559,33.99903],[78.340709,34.001914],[78.345012,33.995642],[78.365541,33.987973],[78.378009,33.969212],[78.391475,33.961487],[78.401726,33.966711],[78.418026,33.966042],[78.43232,33.955896],[78.437298,33.930879],[78.457329,33.908517],[78.457162,33.913128]]
R5 = [[78.11221,34.107054],[78.124402,34.08824],[78.117635,34.085182],[78.104545,34.095623],[78.095004,34.117233],[78.081016,34.119737],[78.07082,34.118781],[78.040917,34.09955],[77.991071,34.100357],[77.96207,34.083282],[77.955653,34.085675],[77.940343,34.080341],[77.940404,34.066734],[77.945471,34.072206],[77.930414,34.0471],[77.924864,34.045258],[77.921891,34.031021],[77.906879,34.019528],[77.909544,34.011785],[77.904832,34.020121],[77.908585,34.005637],[77.890819,34.013967],[77.901105,34.013223],[77.893809,34.016297],[77.876959,34.006441],[77.887585,33.996824],[77.863239,34.001013],[77.866902,33.991403],[77.846578,33.995114],[77.845294,33.989368],[77.835952,33.994548],[77.819388,33.983917],[77.822151,33.973195],[77.81504,33.96992],[77.809225,33.974989],[77.794616,33.95059],[77.779888,33.946655],[77.745206,33.92163],[77.735083,33.924829],[77.736641,33.916584],[77.732411,33.920769],[77.729271,33.915044],[77.7305,33.90123],[77.731583,33.916925],[77.721718,33.927776],[77.706643,33.963557],[77.677787,33.9975],[77.669621,34.023335],[77.603509,34.074835],[77.590265,34.106326],[77.587209,34.137146],[77.575982,34.151958],[77.586466,34.157377],[77.584753,34.163745]]
R0 = [[77.584753,34.163745],[77.58282,34.153504],[77.55873,34.142575],[77.553649,34.146545],[77.525295,34.130729],[77.48193,34.140698],[77.472637,34.150304],[77.470429,34.147557],[77.449389,34.158274],[77.428305,34.157622],[77.403167,34.181178],[77.378321,34.191452],[77.35806,34.181702],[77.348593,34.162203],[77.342072,34.160551],[77.334153,34.167587],[77.333355,34.166278]]


def km(a, b):
    p = math.pi / 180
    x = (b[0] - a[0]) * p * math.cos((a[1] + b[1]) / 2 * p)
    y = (b[1] - a[1]) * p
    return 6371 * math.hypot(x, y)


def drive(day, start, legs, kmh=26):
    """legs: [(line, [(share of the way, height)...])]; a point about every 400 m along the road."""
    t = datetime.strptime(f'{day} {start}', '%Y-%m-%d %H:%M').replace(tzinfo=IST)
    n = 0
    for line, heights in legs:
        total = sum(km(a, b) for a, b in zip(line, line[1:]))
        gone = 0.0
        for a, b in zip(line, line[1:]):
            d = km(a, b)
            steps = max(1, round(d / 0.4))
            for i in range(steps):
                f = (gone + d * i / steps) / total
                lo = max((h for h in heights if h[0] <= f), key=lambda h: h[0])
                hi = min((h for h in heights if h[0] >= f), key=lambda h: h[0])
                g = 0 if hi[0] == lo[0] else (f - lo[0]) / (hi[0] - lo[0])
                add('track_points', id=uid(f'{day}{start}{n}'), trip_id=L, recorded_at=t.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z'),
                    longitude=a[0] + (b[0] - a[0]) * i / steps, latitude=a[1] + (b[1] - a[1]) * i / steps,
                    altitude_m=round(lo[1] + (hi[1] - lo[1]) * g), accuracy_m=9, sync_status='pending')
                n += 1
                t += timedelta(hours=d / steps / kmh)
            gone += d


drive('2026-09-13', '13:40', [(R0, [(0, 3500), (.3, 3240), (.75, 3480), (1, 3130)])], 34)
drive('2026-09-13', '16:00', [(R0[::-1], [(0, 3130), (.25, 3480), (.7, 3240), (1, 3500)])], 34)
drive('2026-09-14', '09:00', [(R1, [(0, 3500), (.18, 4300), (.305, 5359), (.335, 5359), (.42, 4900), (.55, 4000), (.75, 3200), (1, 3144)])], 18)
drive('2026-09-15', '15:50', [(R2, [(0, 3144), (1, 3100)])], 24)
drive('2026-09-17', '08:00', [(R3, [(0, 3100), (.35, 3200), (.7, 3700), (1, 3900)]), (R4, [(0, 3900), (.25, 3980), (.55, 4260), (1, 4240)])], 27)
drive('2026-09-19', '09:00', [(R4[::-1], [(0, 4240), (.45, 4260), (.75, 3980), (1, 3900)]), (R5, [(0, 3900), (.265, 5360), (.295, 5360), (.62, 3900), (.7, 3300), (1, 3500)])], 27)

# ---- Journeys with their own covers ------------------------------------------
K = trip('kerala', 'Christmas in Kerala', 'city', 'Alappuzha, Kerala', '2026-12-22', '2026-12-29', 'active', 'houseboat', 9.4981, 76.3388, 'Meera', 35000)
moment(K, '2026-12-22', '16:10', 'Colour on colour, and tea all the way down the hill.', '😊 Great', 'Munnar', 'Clear, 22°C', (10.0889, 77.0595, 1532), ['munnar_houses'], 'Kerala')
moment(K, '2026-12-23', '07:15', 'Mist first, then tea.', '😌 Calm', 'Munnar', 'Fog, 14°C', (10.0889, 77.0595, 1532), ['munnar_mist'], 'Kerala')
moment(K, '2026-12-24', '15:30', 'Christmas Eve on the backwaters. Lunch was whatever the boat caught.', '🥹 Grateful', 'Alappuzha', 'Clear, 30°C', (9.4981, 76.3388, 2), ['houseboat'], 'Kerala')
moment(K, '2026-12-22', '20:30', 'Cardamom tea on the porch. Eleven degrees and nobody wants to go in.', '😌 Calm', 'Munnar', 'Clear, 11°C', None, [], 'Kerala')
moment(K, '2026-12-24', '20:45', 'Carols from a church across the water.', '🥹 Grateful', 'Alappuzha', 'Clear, 25°C', None, [], 'Kerala')
spend(K, '2026-12-22', 'transport', 4850, 'Cab to Munnar')
spend(K, '2026-12-22', 'stay', 6400, 'Tea estate stay, 2 nights')
spend(K, '2026-12-22', 'food', 720, 'Lunch on the way up')
spend(K, '2026-12-23', 'activity', 600, 'Tea museum and tasting')
spend(K, '2026-12-23', 'food', 980, 'Appam and stew')
spend(K, '2026-12-24', 'transport', 2100, 'Cab to Alappuzha')
spend(K, '2026-12-24', 'stay', 8500, 'Houseboat for a night')
spend(K, '2026-12-24', 'food', 1150, 'Karimeen, twice')

H = trip('hagiang', 'Ha Giang Loop', 'road', 'Ha Giang, Vietnam', '2027-03-06', '2027-03-10', 'active', 'hagiang_road', 22.8026, 104.9784, 'Kabir', 70000)
plan = [
    [('08:30', 'Pick up the bikes', 'Ha Giang city', 'Check brakes, lights and helmets'), ('10:30', 'Quan Ba Heaven Gate', 'Quan Ba', 'First big view of the loop'),
     ('13:00', 'Lunch in Yen Minh', 'Yen Minh', None), ('17:30', 'Homestay check-in', 'Yen Minh', 'Family dinner at 7')],
    [('08:00', 'Ride to Dong Van', 'Dong Van', '50 km of bends, no rush'), ('11:00', 'Lung Cu flag tower', 'Lung Cu', "Vietnam's northern tip"), ('16:00', 'Dong Van old town', 'Dong Van', 'Coffee in the old quarter')],
    [('07:30', 'Ma Pi Leng Pass', 'Ma Pi Leng', 'Go early, before the haze'), ('10:30', 'Boat on the Nho Que river', 'Nho Que', None), ('15:00', 'Meo Vac market', 'Meo Vac', None)],
    [('09:00', 'Ride to Du Gia', 'Du Gia', None), ('14:00', 'Swim at the waterfall', 'Du Gia', None)],
    [('08:30', 'Back to Ha Giang', 'Ha Giang city', None), ('16:00', 'Night bus to Hanoi', 'Ha Giang city', None)],
]
for d, items in enumerate(plan):
    for i, (at, title, place, note) in enumerate(items):
        add('itinerary_items', id=uid(f'plan{d}{i}'), trip_id=H, day_index=d, title=title, notes=note, start_time=at, place_name=place, done=0, sort_order=i,
            sync_status='pending', updated_at=stamp())
spend(H, '2026-12-20', 'transport', 18400, 'Flights to Hanoi')
spend(H, '2026-12-21', 'permit', 2150, 'E-visa')
LONG = ['Phone charger', 'Power bank', 'ID card', 'Passport', 'Wallet', 'Toothbrush', 'Toiletries', 'Clothes for each day', 'Jacket',
        'Comfortable shoes', 'Water bottle', 'Medicines', 'First-aid kit', 'Sunscreen', 'Sunglasses', 'Laundry bag']
for t, ready in ((K, LONG + ['Change of clothes']), (H, ['Passport', 'ID card', 'Wallet', 'Jacket', 'Medicines', 'First-aid kit'])):
    for i, label in enumerate(ready):
        add('packing_items', id=uid(f'pack{t}{i}'), trip_id=t, label=label, packed=1, sort_order=i, sync_status='pending', updated_at=stamp())

for key, title, kind, dest, a, b, lat, lng, region, body, mood in [
    ('varkala_gold', 'Varkala, slow days', 'beach', 'Varkala, Kerala', '2026-11-06', '2026-11-09', 8.7379, 76.7163, 'Kerala', 'The cliff turned gold and everyone went quiet.', '😮 Wow'),
    ('spiti', 'Spiti before the snow', 'trek', 'Spiti Valley, Himachal Pradesh', '2026-06-13', '2026-06-21', 32.0925, 78.2130, 'Himachal Pradesh', 'Dhankar, balanced on its cliff for a thousand years.', '🔥 Epic'),
    ('vizag', 'Vizag by the coast road', 'road', 'Visakhapatnam, Andhra Pradesh', '2026-05-01', '2026-05-03', 17.7215, 83.3320, 'Andhra Pradesh', 'Windows down the whole way.', '😊 Great'),
    ('udaipur', 'Udaipur in the evening', 'city', 'Udaipur, Rajasthan', '2026-02-20', '2026-02-22', 24.5760, 73.6835, 'Rajasthan', 'The palace from the water, just before dark.', '😌 Calm'),
    ('hampi', 'Hampi weekend', 'city', 'Hampi, Karnataka', '2026-01-24', '2026-01-26', 15.3350, 76.4600, 'Karnataka', 'Virupaksha at noon. Worth the heat.', '🥵 Hot'),
]:
    t = trip(key, title, kind, dest, a, b, 'completed', key, lat, lng)
    moment(t, a, '17:20', body, mood, dest.split(',')[0], 'Clear, 26°C', (lat, lng, 60), [key], region)
    if key == 'varkala_gold':
        moment(t, '2026-11-07', '09:10', 'High tide, right up to the rocks.', '🔥 Epic', 'Varkala', 'Cloudy, 28°C', None, ['varkala_waves'], region)
    for n, line in enumerate(['Good food, long walk, early night.', 'Got lost. Best part of the day.', 'One more cup of chai before the road.'][:3]):
        moment(t, b if n == 2 else a, ['20:10', '21:05', '08:40'][n], line, ['😊 Great', '😅 Tough', '😌 Calm'][n], None, None, None, [], region)

# ---- The diary ----------------------------------------------------------------
E = trip('everyday', 'Everyday journal', 'everyday', None, None, None, 'active', None, None, None)
today = NOW.strftime('%Y-%m-%d')
pid = uid('media/diary')
e = uid('diary/today')
body = ('Slow morning. Filter coffee in the brass tumbler, too hot to hold for the first five minutes.\n'
        f'[[photo:{pid}]]\n'
        'Finished the last chapter with the window open. Called home, talked about nothing much, laughed a lot.\n'
        'The Ha Giang plan is done too, all five days of it.\n')
add('entries', id=e, trip_id=E, recorded_at=NOW.replace(hour=0, minute=20).astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z'), body=body, mood='😌 Calm', sync_status='pending', updated_at=stamp())
add('entry_media', id=pid, trip_id=E, entry_id=e, local_uri=f'{HOME}/journal/coffee.jpg', mime_type='image/jpeg', sync_status='pending', updated_at=stamp())
for back, txt, mood in [(1, 'Packed in twenty minutes. A record.', '😊 Great'), (2, 'Long day, good dinner.', '😴 Tired'), (3, 'Rain on the roof all evening.', '😌 Calm'), (5, 'Ran five kilometres without stopping.', '🔥 Epic')]:
    d = NOW - timedelta(days=back)
    add('entries', id=uid(f'diary/{back}'), trip_id=E, recorded_at=iso(d.strftime('%Y-%m-%d'), '21:10'), body=txt, mood=mood, sync_status='pending', updated_at=stamp())
db.commit()
print({t: db.execute(f'SELECT COUNT(*) FROM {t}').fetchone()[0] for t in ('trips', 'entries', 'entry_media', 'expenses', 'itinerary_items', 'track_points')})
db.execute('PRAGMA wal_checkpoint(TRUNCATE)')
db.close()

kv = sqlite3.connect(KV)
kv.execute('CREATE TABLE IF NOT EXISTS catalystLocalStorage (key TEXT NOT NULL, value TEXT NOT NULL, UNIQUE(key))')
for a, b in {'wayfare_guest_mode_v1': '1', 'wayfare_onboarding_done_v1': '1', 'wayfare_telemetry_enabled_v1': 'off', **json.loads(sys.argv[3] if len(sys.argv) > 3 else '{}')}.items():
    kv.execute('INSERT OR REPLACE INTO catalystLocalStorage VALUES (?,?)', (a, b))
kv.commit()
kv.execute('PRAGMA wal_checkpoint(TRUNCATE)')
kv.close()
