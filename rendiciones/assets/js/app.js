// Preview boleta image before upload
document.addEventListener('DOMContentLoaded', () => {
  const fileInput = document.getElementById('boleta-file');
  const preview   = document.getElementById('preview-img');
  const container = document.getElementById('preview-container');

  if (fileInput && preview && container) {
    fileInput.addEventListener('change', () => {
      const file = fileInput.files[0];
      if (!file) { container.classList.add('d-none'); return; }

      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = e => {
          preview.src = e.target.result;
          container.classList.remove('d-none');
        };
        reader.readAsDataURL(file);
      } else {
        container.classList.add('d-none');
      }
    });
  }

  // Format CLP input: add thousand separators while typing
  const montoInput = document.getElementById('monto-input');
  if (montoInput) {
    montoInput.addEventListener('input', () => {
      let raw = montoInput.value.replace(/\D/g, '');
      if (raw) {
        montoInput.value = parseInt(raw, 10).toLocaleString('es-CL');
      }
    });
    // Strip formatting before submit so PHP gets a plain number
    montoInput.closest('form')?.addEventListener('submit', () => {
      montoInput.value = montoInput.value.replace(/\./g, '').replace(',', '.');
    });
  }

  // Auto-dismiss alerts after 5 s
  document.querySelectorAll('.alert.alert-success').forEach(el => {
    setTimeout(() => {
      el.style.transition = 'opacity .5s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 500);
    }, 5000);
  });
});
