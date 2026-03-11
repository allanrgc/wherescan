document.addEventListener("DOMContentLoaded", () => {
    
    // Configura datas padrões (Ex: Daqui 1 semana)
    const today = new Date();
    const nextWeek = new Date(today);
    nextWeek.setDate(nextWeek.getDate() + 7);
    document.getElementById("date-outbound").value = nextWeek.toISOString().split('T')[0];

    // Lida com Autocomplete (agora via Sky Scrapper / Skyscanner)
    setupAutocomplete("origin", "origin-suggestions", "origin-skyid", "origin-entityid");
    setupAutocomplete("destination", "destination-suggestions", "destination-skyid", "destination-entityid");

    // Submissão do Formulário (busca por data específica)
    document.getElementById("search-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        
        const originId = document.getElementById("origin-skyid").value;
        const destId = document.getElementById("destination-skyid").value;
        
        if (!originId || !destId) {
            alert("Por favor, selecione os aeroportos a partir das sugestões para garantir a busca correta.");
            return;
        }

        const payload = {
            originSkyId: originId,
            destinationSkyId: destId,
            originEntityId: document.getElementById("origin-entityid").value,
            destinationEntityId: document.getElementById("destination-entityid").value,
            date: document.getElementById("date-outbound").value,
            returnDate: document.getElementById("date-return").value || null,
            adults: parseInt(document.getElementById("adults").value)
        };

        showLoading("Buscando voos no Skyscanner...", "Procurando Ryanair, EasyJet, e todas as companhias para o menor preço.", false);
        document.getElementById("results-section").classList.add("hidden");
        document.getElementById("scan-results-section").classList.add("hidden");
        document.getElementById("flights-container").innerHTML = "";

        try {
            const response = await fetch("/api/search", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            const data = await response.json();
            hideLoading();

            if (data.status === "success" && data.total > 0) {
                renderFlights(data.data, data.origin, data.destination, data.date);
            } else {
                renderEmptyState(data.error || "Nenhum voo encontrado para essa rota/data.");
            }
        } catch (err) {
            hideLoading();
            renderEmptyState("Erro de conexão com o servidor.");
            console.error(err);
        }
    });

    // Botões de Varredura por Período
    document.querySelectorAll(".period-btn").forEach(btn => {
        btn.addEventListener("click", async () => {
            const months = parseInt(btn.dataset.months);
            const originId = document.getElementById("origin-skyid").value;
            const destId = document.getElementById("destination-skyid").value;

            if (!originId || !destId) {
                alert("Selecione a Origem e o Destino acima antes de iniciar a varredura.");
                return;
            }

            const payload = {
                originSkyId: originId,
                destinationSkyId: destId,
                originEntityId: document.getElementById("origin-entityid").value,
                destinationEntityId: document.getElementById("destination-entityid").value,
                adults: parseInt(document.getElementById("adults").value),
                months: months
            };

            showLoading(
                `Varrendo ${months} ${months === 1 ? 'mês' : 'meses'} no Skyscanner...`,
                "Escaneando várias datas para achar o dia mais barato (inclui Ryanair, EasyJet, etc).",
                true
            );
            document.getElementById("results-section").classList.add("hidden");
            document.getElementById("scan-results-section").classList.add("hidden");
            document.querySelectorAll(".period-btn").forEach(b => b.disabled = true);

            const progressFill = document.getElementById("progress-fill");
            const scanStatus = document.getElementById("scan-status");
            let progress = 0;
            const progressInterval = setInterval(() => {
                if (progress < 90) {
                    progress += Math.random() * 5;
                    progressFill.style.width = Math.min(progress, 90) + "%";
                    scanStatus.textContent = `Escaneando datas... ${Math.floor(Math.min(progress, 90))}%`;
                }
            }, 800);

            try {
                const response = await fetch("/api/scan", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload)
                });

                clearInterval(progressInterval);
                progressFill.style.width = "100%";
                scanStatus.textContent = "Varredura concluída! ✅";

                const data = await response.json();
                await new Promise(r => setTimeout(r, 500));
                hideLoading();

                if (data.status === "success" && data.results_found > 0) {
                    renderScanResults(data.data, months, data.dates_scanned, data.origin, data.destination);
                } else {
                    renderEmptyState(data.error || "Nenhum voo encontrado no período selecionado.");
                }
            } catch (err) {
                clearInterval(progressInterval);
                hideLoading();
                renderEmptyState("Erro de conexão durante a varredura.");
                console.error(err);
            }

            document.querySelectorAll(".period-btn").forEach(b => b.disabled = false);
        });
    });
});

// ===== UI Helpers =====

function showLoading(title, subtitle, showProgress) {
    document.getElementById("loading-title").textContent = title;
    document.getElementById("loading-subtitle").textContent = subtitle;
    document.getElementById("loading-state").classList.remove("hidden");
    const scanProgress = document.getElementById("scan-progress");
    if (showProgress) {
        scanProgress.classList.remove("hidden");
        document.getElementById("progress-fill").style.width = "0%";
        document.getElementById("scan-status").textContent = "Iniciando varredura...";
    } else {
        scanProgress.classList.add("hidden");
    }
}

function hideLoading() {
    document.getElementById("loading-state").classList.add("hidden");
}

// ===== Booking URLs =====

function buildGoogleFlightsUrl(origin, destination, date) {
    return `https://www.google.com/travel/flights?q=Flights+from+${origin}+to+${destination}+on+${date}&curr=EUR`;
}

function buildSkyscannerUrl(origin, destination, date) {
    const d = date.replace(/-/g, '').slice(2);
    return `https://www.skyscanner.fr/transport/flights/${origin.toLowerCase()}/${destination.toLowerCase()}/${d}/`;
}

function buildOmioUrl(origin, destination, date) {
    return `https://www.omio.fr/search?from=${origin}&to=${destination}&date=${date}`;
}

// ===== Autocomplete (agora via Sky Scrapper com entityId) =====
let autocompleteTimeout;

function setupAutocomplete(inputId, dropdownId, hiddenSkyId, hiddenEntityId) {
    const input = document.getElementById(inputId);
    const dropdown = document.getElementById(dropdownId);
    const hiddenSky = document.getElementById(hiddenSkyId);
    const hiddenEntity = document.getElementById(hiddenEntityId);

    input.addEventListener("input", (e) => {
        const value = e.target.value.trim();
        clearTimeout(autocompleteTimeout);
        hiddenSky.value = "";
        hiddenEntity.value = "";

        if (value.length < 2) {
            dropdown.classList.add("hidden");
            return;
        }

        autocompleteTimeout = setTimeout(async () => {
            try {
                const res = await fetch(`/api/airports?query=${encodeURIComponent(value)}`);
                const json = await res.json();
                dropdown.innerHTML = "";
                
                if (json.data && json.data.length > 0) {
                    json.data.forEach(item => {
                        const div = document.createElement("div");
                        div.className = "dropdown-item";
                        const titleText = item.presentation ? item.presentation.suggestionTitle : (item.skyId || 'Desconhecido');
                        const skyId = item.skyId || '';
                        const entityId = item.entityId || '';
                        
                        div.innerHTML = `
                            <span class="city-name">${titleText}</span>
                            <span class="sky-id">${skyId}</span>
                        `;
                        
                        div.addEventListener("click", () => {
                            input.value = titleText;
                            hiddenSky.value = skyId;
                            hiddenEntity.value = entityId;
                            dropdown.classList.add("hidden");
                        });
                        dropdown.appendChild(div);
                    });
                    dropdown.classList.remove("hidden");
                } else {
                    dropdown.classList.add("hidden");
                }
            } catch (error) {
                console.error("Erro no autocomplete:", error);
            }
        }, 400);
    });

    document.addEventListener("click", (e) => {
        if (e.target !== input && !dropdown.contains(e.target)) {
            dropdown.classList.add("hidden");
        }
    });
}

// ===== Renderização =====

function formatDuration(minutes) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h ${m}m`;
}

function formatDateBR(dateStr) {
    const d = new Date(dateStr + "T12:00:00");
    const days = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return `${day}/${month}/${d.getFullYear()} (${days[d.getDay()]})`;
}

function renderBookingLinks(origin, destination, date) {
    return `
        <div class="booking-links">
            <a href="${buildGoogleFlightsUrl(origin, destination, date)}" target="_blank" rel="noopener" class="book-btn book-google">
                <i class="ph ph-airplane-takeoff"></i> Google Flights
            </a>
            <a href="${buildSkyscannerUrl(origin, destination, date)}" target="_blank" rel="noopener" class="book-btn book-sky">
                <i class="ph ph-magnifying-glass"></i> Skyscanner
            </a>
            <a href="${buildOmioUrl(origin, destination, date)}" target="_blank" rel="noopener" class="book-btn book-omio">
                <i class="ph ph-train"></i> Omio
            </a>
        </div>
    `;
}

function renderFlights(flights, origin, destination, date) {
    const container = document.getElementById("flights-container");
    const countBadge = document.getElementById("results-count");
    
    countBadge.innerText = `${flights.length} voos encontrados`;
    document.getElementById("results-section").classList.remove("hidden");
    
    const topFlights = flights.slice(0, 10);

    topFlights.forEach((flight, index) => {
        const isWinner = index === 0;

        const card = document.createElement("div");
        card.className = `flight-card ${isWinner ? 'winner' : ''}`;
        
        // Build info extras
        const airportInfo = flight.origin_airport && flight.dest_airport 
            ? `<div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 0.2rem;">${flight.origin_airport} → ${flight.dest_airport}</div>` 
            : '';
        
        const depTime = flight.departure 
            ? flight.departure.split('T')[1]?.substring(0, 5) || ''
            : '';
        const arrTime = flight.arrival 
            ? flight.arrival.split('T')[1]?.substring(0, 5) || ''
            : '';
        const timeInfo = depTime && arrTime ? `${depTime} → ${arrTime}` : '';
        
        card.innerHTML = `
            <div class="card-airline">
                <div class="airline-icon">
                    ${flight.airline_logo 
                        ? `<img src="${flight.airline_logo}" alt="${flight.airline}" style="width: 35px; height: 35px; border-radius: 8px; object-fit: contain;">`
                        : `<i class="ph-fill ph-airplane-${isWinner ? 'in-flight' : 'tilt'}"></i>`
                    }
                </div>
                <div>
                    <div class="airline-name">${flight.airline}</div>
                    ${isWinner ? '<span style="font-size: 0.8rem; color: #10b981;">🏆 Mais Barato</span>' : ''}
                    ${airportInfo}
                </div>
            </div>
            
            <div class="card-details">
                <div class="detail-item">
                    <div class="detail-value">${timeInfo || formatDuration(flight.duration_total)}</div>
                    <div class="detail-label">${timeInfo ? 'Horário' : 'Duração'}</div>
                </div>
                <div class="detail-item">
                    <div class="detail-value">${formatDuration(flight.duration_total)}</div>
                    <div class="detail-label">Duração Total</div>
                </div>
                <div class="detail-item">
                    <div class="detail-value">${flight.stops_outbound === 0 ? 'Direto' : flight.stops_outbound + ' Escala(s)'}</div>
                    <div class="detail-label">Ida</div>
                </div>
            </div>
            
            <div class="card-price">
                <div class="price-value">${flight.price_formatted || '€' + flight.price}</div>
                <div class="detail-label">Preço (Skyscanner)</div>
            </div>

            ${renderBookingLinks(origin, destination, date)}
        `;
        
        container.appendChild(card);
    });
}

function renderScanResults(results, months, datesScanned, origin, destination) {
    const container = document.getElementById("scan-container");
    const countBadge = document.getElementById("scan-results-count");
    container.innerHTML = "";
    
    countBadge.innerText = `${results.length} datas (de ${datesScanned} escaneadas)`;
    document.getElementById("scan-results-section").classList.remove("hidden");

    const topResults = results.slice(0, 15);

    topResults.forEach((result, index) => {
        const isWinner = index === 0;
        const card = document.createElement("div");
        card.className = `flight-card ${isWinner ? 'winner' : ''}`;

        card.innerHTML = `
            <div class="card-airline">
                <div class="airline-icon">
                    <i class="ph-fill ph-calendar-${isWinner ? 'star' : 'blank'}"></i>
                </div>
                <div>
                    <div class="airline-name">
                        <span class="scan-date-badge">${formatDateBR(result.date)}</span>
                    </div>
                    <div style="margin-top: 0.3rem; font-size: 0.9rem; color: var(--text-muted);">
                        ${result.airline}
                        ${isWinner ? ' — <span style="color: #10b981; font-weight: 600;">🏆 DIA MAIS BARATO</span>' : ''}
                    </div>
                </div>
            </div>
            
            <div class="card-details">
                <div class="detail-item">
                    <div class="detail-value">${formatDuration(result.duration)}</div>
                    <div class="detail-label">Duração</div>
                </div>
                <div class="detail-item">
                    <div class="detail-value">${result.stops === 0 ? 'Direto' : result.stops + ' Escala(s)'}</div>
                    <div class="detail-label">Escalas</div>
                </div>
            </div>
            
            <div class="card-price">
                <div class="price-value">${result.price_formatted || '€' + result.price}</div>
                <div class="detail-label">Preço Mínimo</div>
            </div>

            ${renderBookingLinks(origin, destination, result.date)}
        `;
        container.appendChild(card);
    });
}

function renderEmptyState(message) {
    const container = document.getElementById("flights-container");
    container.innerHTML = `
        <div style="text-align: center; padding: 3rem; color: var(--text-muted);">
            <i class="ph ph-warning-circle" style="font-size: 3rem; margin-bottom: 1rem;"></i>
            <h3>Nenhum resultado</h3>
            <p>${message}</p>
        </div>
    `;
    document.getElementById("results-count").innerText = `0 voos`;
    document.getElementById("results-section").classList.remove("hidden");
}
