import { state, getFilteredRecords } from './state.js?v=35';
import { resourceTypeColors } from './config.js?v=35';

let chart;

export function initChart(canvasEl) {
  const ctx = canvasEl.getContext('2d');
  chart = new Chart(ctx, {
    type: 'doughnut',
    data: { labels: [], datasets: [{ data: [], backgroundColor: [], borderWidth: 0 }] },
    options: {
      cutout: '68%',
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (c) => `${c.label}: ${c.raw}`,
          },
        },
      },
      animation: { duration: 400 },
    },
  });
  updateChart();
}

export function updateChart() {
  if (!chart) return;
  const records = getFilteredRecords();
  const colors = resourceTypeColors(state.theme);
  const counts = {};
  records.forEach(r => { counts[r.resourceType] = (counts[r.resourceType] || 0) + 1; });
  const labels = Object.keys(counts);
  chart.data.labels = labels;
  chart.data.datasets[0].data = labels.map(l => counts[l]);
  chart.data.datasets[0].backgroundColor = labels.map(l => colors[l] || colors.Other);
  chart.update();
}
