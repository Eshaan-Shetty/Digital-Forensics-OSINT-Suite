const clock = document.getElementById("clock");

function paintClock() {
  if (!clock) return;
  clock.textContent = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "short",
  }).format(new Date());
}

paintClock();
setInterval(paintClock, 30000);

document.querySelectorAll("time[datetime]").forEach((node) => {
  const parsed = new Date(node.dateTime);
  if (Number.isNaN(parsed.getTime())) return;
  node.textContent = new Intl.DateTimeFormat(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
});

const activityNode = document.getElementById("activity-data");
const canvas = document.getElementById("activity-chart");
if (activityNode && canvas && window.Chart) {
  const activity = JSON.parse(activityNode.textContent);
  const styles = getComputedStyle(document.documentElement);
  const ink = styles.getPropertyValue("--ink").trim() || "#1a1c19";
  const copper = styles.getPropertyValue("--copper").trim() || "#9c4a24";
  const muted = styles.getPropertyValue("--muted").trim() || "#6e726b";

  new window.Chart(canvas, {
    type: "line",
    data: {
      labels: activity.labels,
      datasets: [
        {
          label: "Events",
          data: activity.counts,
          borderColor: copper,
          backgroundColor: "rgba(156, 74, 36, 0.12)",
          borderWidth: 2,
          pointRadius: 3,
          pointBackgroundColor: ink,
          tension: 0.3,
          fill: true,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: ink,
          titleFont: { family: "Avenir Next, Segoe UI, sans-serif" },
          bodyFont: { family: "Avenir Next, Segoe UI, sans-serif" },
          displayColors: false,
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: muted, font: { family: "Avenir Next, Segoe UI, sans-serif", size: 12 } },
          border: { display: false },
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: muted,
            precision: 0,
            font: { family: "Avenir Next, Segoe UI, sans-serif", size: 12 },
          },
          grid: { color: "rgba(26, 28, 25, 0.08)" },
          border: { display: false },
        },
      },
    },
  });
}

if (window.DataTable) {
  if (document.getElementById("audit-table")) {
    new window.DataTable("#audit-table", {
      order: [[0, "desc"]],
      pageLength: 8,
      lengthChange: false,
      language: {
        search: "",
        searchPlaceholder: "Search the log",
        emptyTable: "No events yet.",
        info: "Showing _START_–_END_ of _TOTAL_",
        infoEmpty: "No events",
        paginate: { previous: "Prev", next: "Next" },
      },
    });
  }

  if (document.getElementById("investigators-table")) {
    new window.DataTable("#investigators-table", {
      order: [[0, "asc"]],
      pageLength: 6,
      lengthChange: false,
      language: {
        search: "",
        searchPlaceholder: "Search investigators",
        emptyTable: "No investigators enrolled yet.",
        info: "Showing _START_–_END_ of _TOTAL_",
        infoEmpty: "No investigators",
        paginate: { previous: "Prev", next: "Next" },
      },
    });
  }
}
