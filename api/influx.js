const { InfluxDB } = require('@influxdata/influxdb-client');

const INFLUX_CONFIG = {
  url: 'http://influx.formacioniot2026.devlon.es',
  token: 'WPejmHqCJWM9dQbGaGt8A_uvNM0m46Ta5-Dy5zpYurE6FQyeDl6HROnR_Z6CrOHD-WdjZ9GvloAuQHDg5I2sqQ==',
  org: 'talde6',
  bucket: 'bucket_talde6',
};

const influx = new InfluxDB({ url: INFLUX_CONFIG.url, token: INFLUX_CONFIG.token });
const queryApi = influx.getQueryApi(INFLUX_CONFIG.org);

const getLatestQueries = () => {
  const clima = `from(bucket: "bucket_talde6")
  |> range(start: -10m)
  |> filter(fn: (r) => r["_measurement"] =~ /clima_proyecto|inclinacion_proyecto/)
  |> filter(fn: (r) => r["_field"] =~ /humedad|temperatura|valor/)
  |> aggregateWindow(every: 1m, fn: mean, createEmpty: false)
  |> keep(columns: ["_time", "_field", "_value"])
  |> last()`;

  const vib = `from(bucket: "vibracion_aire")
  |> range(start: -10m)
  |> filter(fn: (r) => r["_measurement"] == "device_frmpayload_data_vibracion_total_g")
  |> filter(fn: (r) => r["_field"] == "value")
  |> aggregateWindow(every: 1m, fn: mean, createEmpty: false)
  |> keep(columns: ["_time", "_field", "_value"])
  |> last()`;

  return { clima, vib };
};

async function getLatestData() {
  try {
    const { clima, vib } = getLatestQueries();
    const allRows = [];

    const fetchQuery = (flux) => new Promise((resolve, reject) => {
      queryApi.queryRows(flux, {
        next(row, tableMeta) {
          const o = tableMeta.toObject(row);
          if (o._time && o._field && o._value != null) {
            allRows.push({
              time: o._time,
              field: o._field.toLowerCase(),
              value: parseFloat(o._value)
            });
          }
        },
        error: reject,
        complete: resolve
      });
    });

    await Promise.allSettled([fetchQuery(clima), fetchQuery(vib)]);

    if (allRows.length === 0) return null;

    const latest = {};
    for (const row of allRows) {
      if (row.field.includes('temperatura') || row.field.includes('temp')) latest.temp = row.value;
      if (row.field.includes('humedad') || row.field.includes('hum')) latest.hum = row.value;
      if (row.field.includes('valor')) latest.incl = row.value;
      if (row.field.includes('value')) latest.vib = row.value;
    }

    return latest;
  } catch (error) {
    console.error('Error fetching InfluxDB data:', error);
    return null;
  }
}

module.exports = { getLatestData };
