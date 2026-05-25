const API_BASE = 'http://127.0.0.1:8000/api';
let token = localStorage.getItem('token');
let appointmentsData = [];
let currentUser = null;
let appointmentFormListenersInitialized = false;

const currentFile = window.location.pathname.split('/').pop().split('?')[0] || 'index.html';
const currentPage = currentFile === '' ? 'index.html' : currentFile;
const currentPageId = currentPage.replace('.html', '');
const isAuthPage = currentPage === 'index.html';

if (!token || token === 'null' || token === 'undefined') {
    localStorage.removeItem('token');
    token = null;
}

const authHeaders = (extraHeaders = {}) => {
    const headers = { ...extraHeaders };
    if (token) {
        headers['Authorization'] = `Token ${token}`;
    }
    return headers;
};

const fetchJson = async (url, options = {}) => {
    const response = await fetch(url, {
        ...options,
        headers: authHeaders(options.headers || {}),
    });
    const data = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, data };
};

window.onload = () => {
    if (token) {
        if (isAuthPage) {
            window.location.href = 'home.html';
            return;
        }
        loadApp();
    } else if (!isAuthPage) {
        window.location.href = 'index.html';
    }
    highlightSidebarLink();
};

const highlightSidebarLink = () => {
    document.querySelectorAll('.sidebar-nav .nav-link').forEach((link) => {
        link.classList.toggle('active', link.dataset.page === currentPageId);
    });
};

const isBarber = () => currentUser && currentUser.role === 'barber';
const isCustomer = () => currentUser && currentUser.role === 'customer';

const loadProfile = async () => {
    const profileRes = await fetchJson(`${API_BASE}/auth/profile/`);
    if (!profileRes.ok) return;
    const user = profileRes.data;
    const firstNameInput = document.getElementById('profile-first-name');
    const lastNameInput = document.getElementById('profile-last-name');
    const emailInput = document.getElementById('profile-email');
    const phoneInput = document.getElementById('profile-phone');
    const roleInput = document.getElementById('profile-role');

    if (firstNameInput) firstNameInput.value = user.first_name || '';
    if (lastNameInput) lastNameInput.value = user.last_name || '';
    if (emailInput) emailInput.value = user.email || '';
    if (phoneInput) phoneInput.value = user.phone || '';
    if (roleInput) roleInput.value = user.role === 'barber' ? 'Barbero' : 'Cliente';
};

const saveProfile = async () => {
    const firstName = document.getElementById('profile-first-name').value.trim();
    const lastName = document.getElementById('profile-last-name').value.trim();
    const email = document.getElementById('profile-email').value.trim();
    const phone = document.getElementById('profile-phone').value.trim();

    hideError('profile-error');
    document.getElementById('profile-success').classList.add('d-none');

    if (!firstName || !lastName || !email) {
        showError('profile-error', 'Por favor completa nombre, apellido y correo.');
        return;
    }

    const res = await fetchJson(`${API_BASE}/auth/profile/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            first_name: firstName,
            last_name: lastName,
            email,
            phone,
        }),
    });

    if (!res.ok) {
        let message = 'No se pudo actualizar el perfil.';
        if (res.data) {
            if (res.data.detail) message = res.data.detail;
            else if (res.data.email) message = res.data.email[0];
        }
        showError('profile-error', message);
        return;
    }

    document.getElementById('profile-success').classList.remove('d-none');
    document.getElementById('username').textContent = firstName || email;
};

const showError = (elementId, message) => {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.textContent = message;
    el.classList.remove('d-none');
};

const hideError = (elementId) => {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.classList.add('d-none');
};

const login = async () => {
    hideError('login-error');

    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;

    if (!username || !password) {
        showError('login-error', 'Por favor completa todos los campos');
        return;
    }

    try {
        const res = await fetch(`${API_BASE}/auth/login/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        const data = await res.json();

        if (res.ok) {
            token = data.token;
            localStorage.setItem('token', token);
            window.location.href = 'home.html';
        } else {
            const msg = data.detail || data.non_field_errors?.[0] || 'Credenciales inválidas';
            showError('login-error', msg);
        }
    } catch (e) {
        showError('login-error', 'Error de conexión con el servidor');
        console.error(e);
    }
};

const register = async () => {
    hideError('register-error');
    const firstName = document.getElementById('register-first-name').value.trim();
    const lastName = document.getElementById('register-last-name').value.trim();
    const email = document.getElementById('register-email').value.trim();
    const phone = document.getElementById('register-phone').value.trim();
    const role = document.getElementById('register-role')?.value || 'customer';
    const password = document.getElementById('register-password').value;
    const confirmPassword = document.getElementById('register-confirm-password').value;

    if (!firstName || !lastName || !email || !phone || !password || !confirmPassword || !role) {
        showError('register-error', 'Por favor completa todos los campos');
        return;
    }

    if (password !== confirmPassword) {
        showError('register-error', 'Las contraseñas no coinciden');
        return;
    }

    try {
        const username = `${email.split('@')[0]}_${Date.now().toString().slice(-4)}`;
        const res = await fetch(`${API_BASE}/auth/register/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username,
                email,
                first_name: firstName,
                last_name: lastName,
                phone,
                role,
                password,
                confirm_password: confirmPassword
            })
        });
        const data = await res.json();

        if (res.ok) {
            const successEl = document.getElementById('register-success');
            successEl.classList.remove('d-none');
            token = data.token;
            localStorage.setItem('token', token);
            setTimeout(() => {
                window.location.href = 'home.html';
            }, 1200);
        } else {
            let msg = 'Error en el registro';
            if (data.email) msg = 'Este correo ya está registrado';
            else if (data.username) msg = 'Nombre de usuario no válido';
            else if (data.password) msg = data.password[0];
            else if (data.detail) msg = data.detail;
            else if (data.non_field_errors) msg = data.non_field_errors[0];
            showError('register-error', msg);
        }
    } catch (e) {
        showError('register-error', 'Error de conexión con el servidor');
        console.error(e);
    }
};

const renderServiceCard = (service) => {
    return `
        <article class="service-card">
            <h4>${service.name}</h4>
            <p>${service.description || 'Servicio premium disponible.'}</p>
            <span>$${service.price}</span>
        </article>
    `;
};

const renderAppointmentCard = (appointment) => {
    const date = formatDateStr(appointment.appointment_date) || new Date().toLocaleDateString('es-ES', { weekday: 'long', day: '2-digit', month: 'long' });
    const time = appointment.start_time || '10:00';
    const service = appointment.service?.name || 'Servicio';
    const barber = appointment.barber?.full_name || appointment.barber?.username || 'Barbero';
    const customer = appointment.customer?.full_name || appointment.customer?.username || 'Cliente';
    const status = appointment.status ? appointment.status.charAt(0).toUpperCase() + appointment.status.slice(1) : 'Programada';
    const canEdit = appointment.status === 'pending' || appointment.status === 'scheduled';

    return `
    <article class="appointment-card">
        <h4>${service}</h4>
        <p><strong>Fecha:</strong> ${date}</p>
        <p><strong>Hora:</strong> ${time}</p>
        <p><strong>Barbero:</strong> ${barber}</p>
        <div class="status-chip"><i class="fas fa-check-circle"></i> ${status}</div>
        <div class="appointment-actions">
            ${canEdit ? `<button type="button" class="btn btn-sm btn-outline-light" onclick="openEditAppointmentModal(${appointment.id})">Editar</button>` : ''}
            ${appointment.status === 'pending' || appointment.status === 'scheduled' || appointment.status === 'confirmed' ? `<button type="button" class="btn btn-sm btn-danger" onclick="cancelAppointment(${appointment.id})">Cancelar</button>` : ''}
        </div>
    </article>
    `;
};

const renderBarberAppointmentCard = (appointment) => {
    const date = formatDateStr(appointment.appointment_date) || new Date().toLocaleDateString('es-ES', { weekday: 'long', day: '2-digit', month: 'long' });
    const time = appointment.start_time || '10:00';
    const service = appointment.service?.name || 'Servicio';
    const customer = appointment.customer?.full_name || appointment.customer?.username || 'Cliente';

    const statusLabels = {
        'pending': 'Pendiente',
        'confirmed': 'Confirmada',
        'scheduled': 'Programada',
        'completed': 'Completada',
        'cancelled': 'Cancelada',
    };
    const statusLabel = statusLabels[appointment.status] || appointment.status;

    return `
    <article class="appointment-card ${appointment.status}">
        <h4>${service}</h4>
        <p><strong>Cliente:</strong> ${customer}</p>
        <p><strong>Fecha:</strong> ${date}</p>
        <p><strong>Hora:</strong> ${time}</p>
        <div class="status-chip"><i class="fas fa-check-circle"></i> ${statusLabel}</div>
        <div class="appointment-actions">
            ${appointment.status === 'pending' ? `<button type="button" class="btn btn-sm btn-success" onclick="acceptAppointment(${appointment.id})">Aceptar</button>` : ''}
            ${appointment.status === 'pending' || appointment.status === 'confirmed' ? `<button type="button" class="btn btn-sm btn-primary" onclick="completeAppointment(${appointment.id})">Terminar</button>` : ''}
            ${appointment.status === 'pending' || appointment.status === 'confirmed' ? `<button type="button" class="btn btn-sm btn-danger" onclick="cancelAppointment(${appointment.id})">Cancelar</button>` : ''}
        </div>
    </article>
    `;
};

const loadApp = async () => {
    if (!token) {
        logout();
        return;
    }

    try {
        const profileRes = await fetchJson(`${API_BASE}/auth/profile/`);
        if (!profileRes.ok) {
            logout();
            return;
        }

        currentUser = profileRes.data;
        document.getElementById('username').textContent = currentUser.first_name || currentUser.username;

        updateSidebar();
        updateHeader();

        await Promise.all([
            loadServices(),
            loadBarbers(),
            loadAppointments(),
            loadProfile(),
        ]);

        highlightSidebarLink();

        if (!appointmentFormListenersInitialized) {
            initializeAppointmentFormListeners();
        }
    } catch (e) {
        console.error('Error cargando datos:', e);
    }
};

const updateSidebar = () => {
    document.querySelectorAll('.barber-only').forEach(el => el.classList.toggle('d-none', !isBarber()));
    document.querySelectorAll('.customer-only').forEach(el => el.classList.toggle('d-none', !isCustomer()));
};

const updateHeader = () => {
    const panelTitle = document.getElementById('panel-title');
    if (panelTitle) {
        panelTitle.textContent = isBarber() ? 'Panel de Barbero' : 'Panel de Cliente';
    }
    const headerBtn = document.getElementById('header-cta-btn');
    if (headerBtn) {
        if (isBarber()) {
            headerBtn.textContent = 'Gestionar Servicios';
            headerBtn.onclick = () => window.location.href = 'services.html';
        } else {
            headerBtn.textContent = 'Nueva Cita';
            headerBtn.onclick = () => openAppointmentModal();
        }
    }
};

const loadServices = async () => {
    const servicesRes = await fetchJson(`${API_BASE}/services/`);
    const services = servicesRes.ok && Array.isArray(servicesRes.data) ? servicesRes.data : [];

    const servicesList = document.getElementById('services-list');
    if (servicesList) {
        if (isBarber()) {
            servicesList.innerHTML = services.length
                ? services.map(s => `
                    <article class="service-card">
                        <h4>${s.name}</h4>
                        <p>${s.description || 'Servicio premium disponible.'}</p>
                        <span>$${s.price} - ${s.duration_minutes}min</span>
                        <div class="appointment-actions">
                            <button type="button" class="btn btn-sm btn-outline-light" onclick="openEditServiceModal(${s.id}, '${s.name}', '${s.description || ''}', ${s.price}, ${s.duration_minutes})">Editar</button>
                            <button type="button" class="btn btn-sm btn-danger" onclick="deleteService(${s.id})">Eliminar</button>
                        </div>
                    </article>
                `).join('')
                : '<div class="empty-state">No hay servicios disponibles.</div>';
        } else {
            servicesList.innerHTML = services.length
                ? services.map(renderServiceCard).join('')
                : '<div class="empty-state">No hay servicios disponibles.</div>';
        }
    }

    const serviceAdminList = document.getElementById('services-admin-list');
    if (serviceAdminList && isBarber()) {
        serviceAdminList.innerHTML = services.length
            ? services.map(s => `
                <article class="service-card">
                    <h4>${s.name}</h4>
                    <p>${s.description || ''}</p>
                    <span>$${s.price} - ${s.duration_minutes}min</span>
                    <div class="appointment-actions">
                        <button type="button" class="btn btn-sm btn-outline-light" onclick="openEditServiceModal(${s.id}, '${s.name}', '${s.description || ''}', ${s.price}, ${s.duration_minutes})">Editar</button>
                        <button type="button" class="btn btn-sm btn-danger" onclick="deleteService(${s.id})">Eliminar</button>
                    </div>
                </article>
            `).join('')
            : '<div class="empty-state">No hay servicios. Crea el primero.</div>';
    }

    const serviceSelect = document.getElementById('appointment-service');
    if (serviceSelect) {
        serviceSelect.innerHTML = '<option value="">Selecciona un servicio</option>' + services.map(service => `
            <option value="${service.id}">${service.name} - $${service.price}</option>
        `).join('');
    }
};

const loadBarbers = async () => {
    const barbersRes = await fetchJson(`${API_BASE}/auth/barbers/`);
    const barbers = barbersRes.ok && Array.isArray(barbersRes.data) ? barbersRes.data : [];
    const barberSelect = document.getElementById('appointment-barber');
    if (barberSelect) {
        barberSelect.innerHTML = '<option value="">Selecciona un barbero</option>' + barbers.map(barber => `
            <option value="${barber.id}">${barber.full_name || barber.username}</option>
        `).join('');
    }
};

const loadAppointments = async () => {
    const appointmentsRes = await fetchJson(`${API_BASE}/appointments/`);
    appointmentsData = appointmentsRes.ok && Array.isArray(appointmentsRes.data) ? appointmentsRes.data : [];
    updateAppointmentsUI();
};

const updateAppointmentsUI = () => {
    if (isBarber()) {
        const sorted = [...appointmentsData]
            .sort((a, b) => new Date(`${a.appointment_date}T${a.start_time}`) - new Date(`${b.appointment_date}T${b.start_time}`));

        const pendingEl = document.getElementById('barber-appointments-pending');
        if (pendingEl) {
            const pending = sorted.filter(a => a.status === 'pending');
            pendingEl.innerHTML = pending.length
                ? pending.map(renderBarberAppointmentCard).join('')
                : '<div class="empty-state">No hay citas pendientes.</div>';
        }

        const confirmedEl = document.getElementById('barber-appointments-confirmed');
        if (confirmedEl) {
            const confirmed = sorted.filter(a => a.status === 'confirmed' || a.status === 'scheduled');
            confirmedEl.innerHTML = confirmed.length
                ? confirmed.map(renderBarberAppointmentCard).join('')
                : '<div class="empty-state">No hay citas confirmadas.</div>';
        }

        const historyEl = document.getElementById('barber-appointments-history');
        if (historyEl) {
            const history = sorted.filter(a => a.status === 'completed' || a.status === 'cancelled');
            historyEl.innerHTML = history.length
                ? history.map(renderBarberAppointmentCard).join('')
                : '<div class="empty-state">No hay historial.</div>';
        }
    }

    const upcoming = appointmentsData
        .filter(appt => appt.status !== 'cancelled' && appt.status !== 'completed')
        .sort((a, b) => new Date(`${a.appointment_date}T${a.start_time}`) - new Date(`${b.appointment_date}T${b.start_time}`));

    const appointmentsList = document.getElementById('appointments-list');
    if (appointmentsList) {
        if (isBarber()) {
            appointmentsList.innerHTML = upcoming.length
                ? upcoming.map(renderBarberAppointmentCard).join('')
                : '<div class="empty-state">No hay citas programadas aún.</div>';
        } else {
            appointmentsList.innerHTML = upcoming.length
                ? upcoming.map(renderAppointmentCard).join('')
                : '<div class="empty-state">No tienes citas programadas aún.</div>';
        }
    }

    const appointmentsCountEl = document.getElementById('appointments-count');
    if (appointmentsCountEl) {
        const count = isBarber()
            ? appointmentsData.filter(a => a.status === 'pending').length
            : upcoming.length;
        appointmentsCountEl.textContent = count;
    }
};

const setAppointmentDateMin = () => {
    const dateInput = document.getElementById('appointment-date');
    const timeInput = document.getElementById('appointment-time');
    if (!dateInput) return;
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    dateInput.min = today;

    if (timeInput) {
        if (dateInput.value === today) {
            const hours = String(now.getHours()).padStart(2, '0');
            const mins = String(now.getMinutes()).padStart(2, '0');
            timeInput.min = `${hours}:${mins}`;
        } else {
            timeInput.min = WORK_START;
        }
    }
};

const showAvailabilityMessage = (message, type = 'info') => {
    const el = document.getElementById('appointment-availability');
    if (!el) return;
    el.textContent = message;
    el.className = `alert alert-${type} mt-3`;
    el.classList.remove('d-none');
};

const hideAvailabilityMessage = () => {
    const el = document.getElementById('appointment-availability');
    if (el) {
        el.classList.add('d-none');
    }
};

const setAppointmentFormMode = (mode, appointment = null) => {
    const title = document.getElementById('appointment-modal-title');
    const submitButton = document.getElementById('appointment-form-submit');
    const appointmentIdInput = document.getElementById('appointment-id');

    if (mode === 'edit' && appointment) {
        title.textContent = 'Editar Cita';
        submitButton.textContent = 'Guardar cambios';
        appointmentIdInput.value = appointment.id;
        document.getElementById('appointment-service').value = appointment.service?.id || '';
        document.getElementById('appointment-barber').value = appointment.barber?.id || '';
        document.getElementById('appointment-date').value = appointment.appointment_date || '';
        document.getElementById('appointment-time').value = appointment.start_time || '';
        checkAvailability();
    } else {
        title.textContent = 'Nueva Cita';
        submitButton.textContent = 'Agendar cita';
        appointmentIdInput.value = '';
        document.getElementById('appointment-form').reset();
        setAppointmentDateMin();
    }
};

const openEditAppointmentModal = async (appointmentId) => {
    const appointment = appointmentsData.find(appt => appt.id === appointmentId);
    if (!appointment) return;
    document.getElementById('appointment-modal').classList.remove('d-none');
    hideError('appointment-form-error');
    hideAvailabilityMessage();
    setAppointmentFormMode('edit', appointment);
};

const updateAppointment = async (appointmentId, payload) => {
    const res = await fetchJson(`${API_BASE}/appointments/${appointmentId}/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });

    if (!res.ok) {
        const error = res.data;
        let message = 'No se pudo actualizar la cita.';
        if (error) {
            if (error.detail) message = error.detail;
            else if (typeof error === 'string') message = error;
            else if (error.service) message = error.service[0];
            else if (error.barber) message = error.barber[0];
            else if (error.appointment_date) message = error.appointment_date[0];
            else if (error.start_time) message = error.start_time[0];
        }
        showError('appointment-form-error', message);
        return false;
    }

    const updatedAppointment = res.data;
    appointmentsData = appointmentsData.map(appt => appt.id === updatedAppointment.id ? updatedAppointment : appt);
    updateAppointmentsUI();
    closeAppointmentModal();
    showAppointmentSuccess(updatedAppointment);
    return true;
};

const acceptAppointment = async (appointmentId) => {
    const res = await fetchJson(`${API_BASE}/appointments/${appointmentId}/accept/`, {
        method: 'POST',
    });

    if (!res.ok) {
        const message = res.data?.detail || 'No se pudo aceptar la cita.';
        alert(message);
        return;
    }

    const updated = res.data;
    appointmentsData = appointmentsData.map(appt => appt.id === updated.id ? updated : appt);
    updateAppointmentsUI();
};

const completeAppointment = async (appointmentId) => {
    if (!window.confirm('¿Marcar esta cita como completada?')) return;

    const res = await fetchJson(`${API_BASE}/appointments/${appointmentId}/complete/`, {
        method: 'POST',
    });

    if (!res.ok) {
        const message = res.data?.detail || 'No se pudo completar la cita.';
        alert(message);
        return;
    }

    const updated = res.data;
    appointmentsData = appointmentsData.map(appt => appt.id === updated.id ? updated : appt);
    updateAppointmentsUI();
};

const cancelAppointment = async (appointmentId) => {
    if (!window.confirm('¿Estás seguro de que deseas cancelar esta cita?')) return;

    const res = await fetchJson(`${API_BASE}/appointments/${appointmentId}/cancel/`, {
        method: 'POST',
    });

    if (!res.ok) {
        const message = res.data?.detail || 'No se pudo cancelar la cita.';
        alert(message);
        return;
    }

    const cancelled = res.data;
    appointmentsData = appointmentsData.map(appt => appt.id === cancelled.id ? cancelled : appt);
    updateAppointmentsUI();
};

const WORK_START = '09:00';
const WORK_END = '21:00';

const formatDateStr = (dateStr) => {
    if (!dateStr) return '';
    const [year, month, day] = dateStr.split('-');
    const date = new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10));
    return date.toLocaleDateString('es-ES', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
};

const validateLocalTime = (date, time) => {
    if (!date || !time) return null;
    const now = new Date();
    const today = now.toISOString().split('T')[0];

    if (date < today) return 'No puedes agendar citas en fechas pasadas.';

    if (date === today && time <= now.toTimeString().slice(0, 5)) {
        return 'No puedes agendar una cita en una hora que ya pasó.';
    }

    if (time < WORK_START) return 'La hora de atención es desde las 09:00.';
    if (time >= WORK_END) return 'La hora de atención es hasta las 21:00.';

    return null;
};

const checkAvailability = async () => {
    hideError('appointment-form-error');
    hideAvailabilityMessage();

    const barber = document.getElementById('appointment-barber').value;
    const service = document.getElementById('appointment-service').value;
    const date = document.getElementById('appointment-date').value;
    const time = document.getElementById('appointment-time').value;

    if (!barber || !service || !date || !time) {
        return null;
    }

    const localError = validateLocalTime(date, time);
    if (localError) {
        showAvailabilityMessage(localError, 'warning');
        return false;
    }

    const res = await fetchJson(`${API_BASE}/appointments/availability/?barber_id=${barber}&service_id=${service}&date=${date}&start_time=${time}`);
    if (!res.ok) {
        showAvailabilityMessage(res.data?.detail || 'No se pudo verificar la disponibilidad.', 'warning');
        return false;
    }

    if (res.data.available) {
        showAvailabilityMessage('Horario disponible. Puedes agendar tu cita.', 'success');
        return true;
    }

    let msg = '';

    if (Array.isArray(res.data.errors) && res.data.errors.length > 0) {
        msg = res.data.errors.join(' ');
    } else {
        msg = 'El horario no está disponible para este barbero.';
    }

    if (Array.isArray(res.data.suggested_barbers) && res.data.suggested_barbers.length > 0) {
        const names = res.data.suggested_barbers.map(b => b.full_name).join(', ');
        msg += ` Prueba con otro barbero disponible: ${names}.`;
    }

    if (Array.isArray(res.data.suggested_times) && res.data.suggested_times.length > 0) {
        msg += ` Horarios sugeridos para este barbero: ${res.data.suggested_times.join(', ')}.`;
    }

    showAvailabilityMessage(msg, 'warning');
    return false;
};

const updateTimeConstraint = () => {
    const dateInput = document.getElementById('appointment-date');
    const timeInput = document.getElementById('appointment-time');
    if (!dateInput || !timeInput) return;
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    if (dateInput.value === today) {
        const hours = String(now.getHours()).padStart(2, '0');
        const mins = String(now.getMinutes()).padStart(2, '0');
        timeInput.min = `${hours}:${mins}`;
    } else {
        timeInput.min = WORK_START;
    }
};

const initializeAppointmentFormListeners = () => {
    const selectors = ['appointment-service', 'appointment-barber', 'appointment-date', 'appointment-time'];
    selectors.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('change', checkAvailability);
        }
    });

    const dateInput = document.getElementById('appointment-date');
    if (dateInput) {
        dateInput.addEventListener('change', updateTimeConstraint);
    }

    appointmentFormListenersInitialized = true;
};

const openAppointmentModal = () => {
    document.getElementById('appointment-modal').classList.remove('d-none');
    hideError('appointment-form-error');
    hideAvailabilityMessage();
    setAppointmentFormMode('create');
};

const closeAppointmentModal = () => {
    document.getElementById('appointment-modal').classList.add('d-none');
    hideError('appointment-form-error');
    hideAvailabilityMessage();
    document.getElementById('appointment-form').reset();
};

const showAppointmentSuccess = (appointment) => {
    document.getElementById('appointment-success-service').textContent = appointment.service?.name || 'Servicio';
    document.getElementById('appointment-success-date').textContent = formatDateStr(appointment.appointment_date);
    document.getElementById('appointment-success-time').textContent = appointment.start_time;
    document.getElementById('appointment-success-barber').textContent = appointment.barber?.full_name || appointment.barber?.username || 'Barbero';
    document.getElementById('appointment-success').classList.remove('d-none');
};

const closeAppointmentSuccess = () => {
    document.getElementById('appointment-success').classList.add('d-none');
};

const scheduleAppointment = async () => {
    hideError('appointment-form-error');
    hideAvailabilityMessage();

    const service = document.getElementById('appointment-service').value;
    const date = document.getElementById('appointment-date').value;
    const time = document.getElementById('appointment-time').value;
    const barber = document.getElementById('appointment-barber').value;

    if (!service || !date || !time || !barber) {
        showError('appointment-form-error', 'Por favor completa todos los campos');
        return;
    }

    const localError = validateLocalTime(date, time);
    if (localError) {
        showError('appointment-form-error', localError);
        return;
    }

    const available = await checkAvailability();
    if (available !== true) {
        return;
    }

    const payload = {
        service: parseInt(service, 10),
        barber: parseInt(barber, 10),
        appointment_date: date,
        start_time: time,
    };

    const appointmentId = document.getElementById('appointment-id').value;
    if (appointmentId) {
        await updateAppointment(appointmentId, payload);
        return;
    }

    const res = await fetchJson(`${API_BASE}/appointments/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });

    if (!res.ok) {
        const error = res.data;
        let message = 'No se pudo agendar la cita.';
        if (error) {
            if (error.detail) message = error.detail;
            else if (typeof error === 'string') message = error;
            else if (error.service) message = error.service[0];
            else if (error.barber) message = error.barber[0];
            else if (error.appointment_date) message = error.appointment_date[0];
            else if (error.start_time) message = error.start_time[0];
        }
        showError('appointment-form-error', message);
        return;
    }

    const appointment = res.data;
    appointmentsData.unshift(appointment);
    updateAppointmentsUI();
    closeAppointmentModal();
    showAppointmentSuccess(appointment);
};

const openServiceModal = () => {
    document.getElementById('service-modal-title').textContent = 'Nuevo Servicio';
    document.getElementById('service-form-submit').textContent = 'Crear Servicio';
    document.getElementById('service-id').value = '';
    document.getElementById('service-form').reset();
    document.getElementById('service-modal').classList.remove('d-none');
    hideError('service-form-error');
};

const openEditServiceModal = (id, name, description, price, duration) => {
    document.getElementById('service-modal-title').textContent = 'Editar Servicio';
    document.getElementById('service-form-submit').textContent = 'Guardar Cambios';
    document.getElementById('service-id').value = id;
    document.getElementById('service-name').value = name;
    document.getElementById('service-description').value = description;
    document.getElementById('service-price').value = price;
    document.getElementById('service-duration').value = duration;
    document.getElementById('service-modal').classList.remove('d-none');
    hideError('service-form-error');
};

const closeServiceModal = () => {
    document.getElementById('service-modal').classList.add('d-none');
    hideError('service-form-error');
    document.getElementById('service-form').reset();
};

const saveService = async () => {
    hideError('service-form-error');

    const id = document.getElementById('service-id').value;
    const name = document.getElementById('service-name').value.trim();
    const description = document.getElementById('service-description').value.trim();
    const price = document.getElementById('service-price').value.trim();
    const duration = document.getElementById('service-duration').value.trim();

    if (!name || !price || !duration) {
        showError('service-form-error', 'Nombre, precio y duración son obligatorios.');
        return;
    }

    const payload = {
        name,
        description,
        price: parseFloat(price),
        duration_minutes: parseInt(duration, 10),
    };

    const method = id ? 'PATCH' : 'POST';
    const url = id ? `${API_BASE}/services/${id}/` : `${API_BASE}/services/`;

    const res = await fetchJson(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });

    if (!res.ok) {
        const error = res.data;
        let message = 'No se pudo guardar el servicio.';
        if (error) {
            if (error.detail) message = error.detail;
            else if (error.name) message = error.name[0];
            else if (typeof error === 'object') message = Object.values(error).flat().join(', ');
        }
        showError('service-form-error', message);
        return;
    }

    closeServiceModal();
    await loadServices();
};

const deleteService = async (id) => {
    if (!window.confirm('¿Estás seguro de eliminar este servicio?')) return;

    const res = await fetchJson(`${API_BASE}/services/${id}/`, {
        method: 'DELETE',
    });

    if (!res.ok) {
        alert(res.data?.detail || 'No se pudo eliminar el servicio.');
        return;
    }

    await loadServices();
};

const showAgenda = () => {
    window.location.href = 'appointments.html';
};

const logout = () => {
    localStorage.removeItem('token');
    token = null;
    currentUser = null;
    hideError('register-error');
    hideError('login-error');
    const successEl = document.getElementById('register-success');
    if (successEl) successEl.classList.add('d-none');
    window.location.href = 'index.html';
};
