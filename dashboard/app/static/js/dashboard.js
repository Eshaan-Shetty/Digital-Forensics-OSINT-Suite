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
  const ink = styles.getPropertyValue("--ink").trim() || "#0f172a";
  const accent = styles.getPropertyValue("--accent").trim() || "#2563eb";
  const muted = styles.getPropertyValue("--muted").trim() || "#475569";

  new window.Chart(canvas, {
    type: "line",
    data: {
      labels: activity.labels,
      datasets: [
        {
          label: "Events",
          data: activity.counts,
          borderColor: accent,
          backgroundColor: "rgba(37, 99, 235, 0.12)",
          borderWidth: 2.5,
          pointRadius: 3.5,
          pointBackgroundColor: accent,
          pointBorderColor: "#ffffff",
          pointBorderWidth: 1.5,
          tension: 0.35,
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
          titleFont: { family: "Inter, -apple-system, Segoe UI, sans-serif" },
          bodyFont: { family: "Inter, -apple-system, Segoe UI, sans-serif" },
          displayColors: false,
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: muted, font: { family: "Inter, -apple-system, Segoe UI, sans-serif", size: 12 } },
          border: { display: false },
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: muted,
            precision: 0,
            font: { family: "Inter, -apple-system, Segoe UI, sans-serif", size: 12 },
          },
          grid: { color: "rgba(15, 23, 42, 0.07)" },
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
      columnDefs: [{ orderable: false, targets: -1 }],
      language: {
        search: "",
        searchPlaceholder: "Search users",
        emptyTable: "No authorized users found.",
        info: "Showing _START_–_END_ of _TOTAL_",
        infoEmpty: "No users",
        paginate: { previous: "Prev", next: "Next" },
      },
    });
  }
}
