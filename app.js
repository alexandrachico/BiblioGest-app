// 1. CONEXIÓN A SUPABASE
const SUPABASE_URL = 'https://uytsrgpoosfhtqtidcln.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_Rv0S--s2KlxPBF95X6UM5w_xzKxLxHR';
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Estado global
let libros = [];
let lectores = [];
let prestamos = [];
let rolActual = null; // 'admin' o 'lector'

// 2. VERIFICAR CONEXIÓN EN PANTALLA DE LOGIN
async function verificarConexionSupabase() {
  const pill = document.getElementById('estado-supabase');
  const { error } = await supabaseClient.from('libros').select('id').limit(1);

  if (error) {
    pill.className = 'status-pill status-err';
    pill.innerHTML = '<span class="dot"></span> Revisar conexión o tablas en Supabase';
  } else {
    pill.className = 'status-pill status-ok';
    pill.innerHTML = '<span class="dot"></span> Conectado a Supabase';
  }
}

// 3. LOGIN, ROLES Y CERRAR SESIÓN
function accesoRapido(usuario, password) {
  document.getElementById('login-usuario').value = usuario;
  document.getElementById('login-password').value = password;
  autenticar(usuario, password);
}

function iniciarSesion(e) {
  e.preventDefault();
  const usuario = document.getElementById('login-usuario').value.trim().toLowerCase();
  const password = document.getElementById('login-password').value.trim();
  autenticar(usuario, password);
}

async function autenticar(usuario, password) {
  const errorEl = document.getElementById('login-error');
  errorEl.textContent = '';

  if (usuario === 'admin' && password === 'ABCDE') {
    rolActual = 'admin';
  } else if (usuario === 'lector' && password === '9876') {
    rolActual = 'lector';
  } else {
    errorEl.textContent = 'Usuario o contraseña incorrectos. Usa admin/ABCDE o lector/9876.';
    return;
  }

  aplicarPermisosPorRol();
  document.getElementById('pantalla-login').classList.add('hidden');
  document.getElementById('app-principal').classList.remove('hidden');
  await cargarDatosIniciales();
}

function aplicarPermisosPorRol() {
  const badgeRol = document.getElementById('badge-rol-activo');
  const navPrestamos = document.getElementById('nav-prestamos');
  const navLibros = document.getElementById('nav-libros');
  const navLectores = document.getElementById('nav-lectores');
  const btnNuevoLibro = document.getElementById('btn-nuevo-libro');
  const colAccionLibros = document.getElementById('col-accion-libros');

  if (rolActual === 'admin') {
    badgeRol.textContent = 'Rol: Administrador';
    navPrestamos.classList.remove('hidden');
    navLectores.classList.remove('hidden');
    btnNuevoLibro.classList.remove('hidden');
    colAccionLibros.classList.remove('hidden');
    cambiarVista('prestamos', navPrestamos);
  } else {
    badgeRol.textContent = 'Rol: Vista Lector';
    navPrestamos.classList.add('hidden');
    navLectores.classList.add('hidden');
    btnNuevoLibro.classList.add('hidden');
    colAccionLibros.classList.add('hidden');
    cambiarVista('libros', navLibros);
  }
}

function cerrarSesion() {
  rolActual = null;
  document.getElementById('app-principal').classList.add('hidden');
  document.getElementById('pantalla-login').classList.remove('hidden');
  document.getElementById('login-password').value = '';
}

// 4. CARGA INICIAL DESDE SUPABASE
async function cargarDatosIniciales() {
  const [resLibros, resLectores, resPrestamos] = await Promise.all([
    supabaseClient.from('libros').select('*').order('creado_en', { ascending: false }),
    supabaseClient.from('lectores').select('*').order('creado_en', { ascending: false }),
    supabaseClient
      .from('prestamos')
      .select(`
        id,
        libro_id,
        lector_id,
        fecha_devolucion_esperada,
        estado,
        libros ( titulo ),
        lectores ( nombre, codigo_carnet )
      `)
      .eq('estado', 'prestado')
      .order('fecha_devolucion_esperada', { ascending: true })
  ]);

  if (resLibros.error || resLectores.error || resPrestamos.error) {
    console.error('Error cargando datos:', resLibros.error || resLectores.error || resPrestamos.error);
    alert('No se pudieron cargar los datos de Supabase.');
    return;
  }

  libros = resLibros.data || [];
  lectores = resLectores.data || [];
  prestamos = resPrestamos.data || [];

  renderizarPrestamos();
  filtrarLibros();
  renderizarLectores();
}

// 5. NAVEGACIÓN Y MODALES
function cambiarVista(vistaId, boton) {
  document.querySelectorAll('.vista').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));

  document.getElementById(`vista-${vistaId}`).classList.add('active');
  if (boton) boton.classList.add('active');
}

function abrirModal(modalId) {
  if (modalId === 'modal-prestamo') prepararFormularioPrestamo();
  document.getElementById(modalId).classList.add('open');
}

function cerrarModal(modalId) {
  document.getElementById(modalId).classList.remove('open');
}

// 6. RENDERIZADO DE TABLAS
function renderizarPrestamos() {
  const tbody = document.getElementById('tabla-prestamos');
  const hoy = new Date().toISOString().split('T')[0];
  const activos = prestamos.filter(p => p.estado === 'prestado');

  if (activos.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#64748b;">No hay préstamos activos</td></tr>';
    return;
  }

  tbody.innerHTML = activos.map(p => {
    const atrasado = p.fecha_devolucion_esperada < hoy;
    return `
      <tr>
        <td><strong>${p.libros?.titulo || 'Libro'}</strong></td>
        <td>${p.lectores?.nombre || 'Lector'}</td>
        <td>${p.lectores?.codigo_carnet || '-'}</td>
        <td>${p.fecha_devolucion_esperada}</td>
        <td><span class="${atrasado ? 'badge-alerta' : 'badge-ok'}">${atrasado ? 'Atrasado' : 'En plazo'}</span></td>
        <td><button class="btn-devolver" onclick="marcarDevuelto('${p.id}')">Devolver</button></td>
      </tr>
    `;
  }).join('');
}

function renderizarLibros(lista = libros) {
  const tbody = document.getElementById('tabla-libros');
  const esAdmin = rolActual === 'admin';
  const columnas = esAdmin ? 5 : 4;

  if (lista.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${columnas}" style="text-align:center; color:#64748b;">No hay libros registrados</td></tr>`;
    return;
  }

  tbody.innerHTML = lista.map(l => `
    <tr>
      <td><strong>${l.titulo}</strong></td>
      <td>${l.autor}</td>
      <td>${l.categoria}</td>
      <td><span class="${l.copias_disponibles > 0 ? 'badge-ok' : 'badge-alerta'}">${l.copias_disponibles} / ${l.copias_totales}</span></td>
      ${esAdmin ? `<td><button class="btn-secundario" onclick="abrirModalEditarLibro('${l.id}')">Editar</button></td>` : ''}
    </tr>
  `).join('');
}

function renderizarLectores() {
  const tbody = document.getElementById('tabla-lectores');

  if (lectores.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:#64748b;">No hay lectores registrados</td></tr>';
    return;
  }

  tbody.innerHTML = lectores.map(lec => `
    <tr>
      <td><strong>${lec.nombre}</strong></td>
      <td>${lec.codigo_carnet}</td>
      <td><span class="${lec.estado === 'activo' ? 'badge-ok' : 'badge-alerta'}">${lec.estado}</span></td>
      <td><button class="btn-secundario" onclick="abrirModalEditarLector('${lec.id}')">Editar</button></td>
    </tr>
  `).join('');
}

// 7. PRÉSTAMOS Y DEVOLUCIONES
function prepararFormularioPrestamo() {
  const selectLector = document.getElementById('select-lector');
  const lectoresActivos = lectores.filter(l => l.estado === 'activo');

  selectLector.innerHTML = lectoresActivos.length > 0
    ? lectoresActivos.map(l => `<option value="${l.id}">${l.nombre} (${l.codigo_carnet})</option>`).join('')
    : '<option value="">No hay lectores activos</option>';

  const selectLibro = document.getElementById('select-libro');
  const disponibles = libros.filter(l => l.copias_disponibles > 0);

  selectLibro.innerHTML = disponibles.length > 0
    ? disponibles.map(l => `<option value="${l.id}">${l.titulo} (Disp: ${l.copias_disponibles})</option>`).join('')
    : '<option value="">No hay libros disponibles</option>';

  const fechaSugerida = new Date();
  fechaSugerida.setDate(fechaSugerida.getDate() + 7);
  document.getElementById('fecha-devolucion').value = fechaSugerida.toISOString().split('T')[0];
}

async function guardarPrestamo(e) {
  e.preventDefault();
  const lectorId = document.getElementById('select-lector').value;
  const libroId = document.getElementById('select-libro').value;
  const fechaDev = document.getElementById('fecha-devolucion').value;

  if (!lectorId || !libroId) {
    alert('Selecciona un lector activo y un libro disponible.');
    return;
  }

  const libro = libros.find(l => l.id === libroId);
  if (!libro || libro.copias_disponibles <= 0) {
    alert('El libro seleccionado no tiene copias disponibles.');
    return;
  }

  const { error: errPrestamo } = await supabaseClient.from('prestamos').insert([
    {
      libro_id: libroId,
      lector_id: lectorId,
      fecha_devolucion_esperada: fechaDev,
      estado: 'prestado'
    }
  ]);

  if (errPrestamo) {
    alert('Error al registrar préstamo: ' + errPrestamo.message);
    return;
  }

  await supabaseClient
    .from('libros')
    .update({ copias_disponibles: libro.copias_disponibles - 1 })
    .eq('id', libroId);

  cerrarModal('modal-prestamo');
  await cargarDatosIniciales();
}

async function marcarDevuelto(prestamoId) {
  const prestamo = prestamos.find(p => p.id === prestamoId);
  if (!prestamo) return;

  const { error: errDev } = await supabaseClient
    .from('prestamos')
    .update({ estado: 'devuelto' })
    .eq('id', prestamoId);

  if (errDev) {
    alert('Error al marcar devolución: ' + errDev.message);
    return;
  }

  const libro = libros.find(l => l.id === prestamo.libro_id);
  if (libro) {
    await supabaseClient
      .from('libros')
      .update({ copias_disponibles: libro.copias_disponibles + 1 })
      .eq('id', libro.id);
  }

  await cargarDatosIniciales();
}

// 8. LIBROS (CREAR, EDITAR Y BUSCAR)
async function guardarLibro(e) {
  e.preventDefault();
  const titulo = document.getElementById('libro-titulo').value.trim();
  const autor = document.getElementById('libro-autor').value.trim();
  const categoria = document.getElementById('libro-categoria').value.trim();
  const copias = parseInt(document.getElementById('libro-copias').value, 10);

  const { error } = await supabaseClient.from('libros').insert([
    {
      titulo,
      autor,
      categoria,
      copias_totales: copias,
      copias_disponibles: copias
    }
  ]);

  if (error) {
    alert('Error al guardar el libro: ' + error.message);
    return;
  }

  e.target.reset();
  cerrarModal('modal-libro');
  await cargarDatosIniciales();
}

function abrirModalEditarLibro(id) {
  const libro = libros.find(item => item.id === id);
  if (!libro) return;

  document.getElementById('edit-libro-id').value = libro.id;
  document.getElementById('edit-libro-titulo').value = libro.titulo;
  document.getElementById('edit-libro-autor').value = libro.autor;
  document.getElementById('edit-libro-categoria').value = libro.categoria;
  document.getElementById('edit-libro-totales').value = libro.copias_totales;

  abrirModal('modal-editar-libro');
}

async function guardarEdicionLibro(e) {
  e.preventDefault();
  const id = document.getElementById('edit-libro-id').value;
  const libro = libros.find(item => item.id === id);
  if (!libro) return;

  const nuevasTotales = parseInt(document.getElementById('edit-libro-totales').value, 10);
  const diferencia = nuevasTotales - libro.copias_totales;
  const nuevasDisponibles = Math.max(0, libro.copias_disponibles + diferencia);

  const { error } = await supabaseClient
    .from('libros')
    .update({
      titulo: document.getElementById('edit-libro-titulo').value.trim(),
      autor: document.getElementById('edit-libro-autor').value.trim(),
      categoria: document.getElementById('edit-libro-categoria').value.trim(),
      copias_totales: nuevasTotales,
      copias_disponibles: nuevasDisponibles
    })
    .eq('id', id);

  if (error) {
    alert('Error al editar el libro: ' + error.message);
    return;
  }

  cerrarModal('modal-editar-libro');
  await cargarDatosIniciales();
}

function filtrarLibros() {
  const texto = document.getElementById('buscador-libros').value.toLowerCase();
  const filtrados = libros.filter(l =>
    l.titulo.toLowerCase().includes(texto) || l.autor.toLowerCase().includes(texto)
  );
  renderizarLibros(filtrados);
}

// 9. LECTORES (CREAR Y EDITAR)
async function guardarLector(e) {
  e.preventDefault();
  const nombre = document.getElementById('lector-nombre').value.trim();
  const codigo_carnet = document.getElementById('lector-carnet').value.trim();

  const { error } = await supabaseClient.from('lectores').insert([
    { nombre, codigo_carnet, estado: 'activo' }
  ]);

  if (error) {
    alert('Error al registrar lector: ' + error.message);
    return;
  }

  e.target.reset();
  cerrarModal('modal-lector');
  await cargarDatosIniciales();
}

function abrirModalEditarLector(id) {
  const lector = lectores.find(item => item.id === id);
  if (!lector) return;

  document.getElementById('edit-lector-id').value = lector.id;
  document.getElementById('edit-lector-nombre').value = lector.nombre;
  document.getElementById('edit-lector-carnet').value = lector.codigo_carnet;
  document.getElementById('edit-lector-estado').value = lector.estado;

  abrirModal('modal-editar-lector');
}

async function guardarEdicionLector(e) {
  e.preventDefault();
  const id = document.getElementById('edit-lector-id').value;

  const { error } = await supabaseClient
    .from('lectores')
    .update({
      nombre: document.getElementById('edit-lector-nombre').value.trim(),
      codigo_carnet: document.getElementById('edit-lector-carnet').value.trim(),
      estado: document.getElementById('edit-lector-estado').value
    })
    .eq('id', id);

  if (error) {
    alert('Error al editar lector: ' + error.message);
    return;
  }

  cerrarModal('modal-editar-lector');
  await cargarDatosIniciales();
}

// Verificar conexión al abrir la página
verificarConexionSupabase();