# Render has no native .NET runtime, so the API ships as a container.
# Built from the repo root: docker build -f apps/api/Dockerfile .

FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

# Project files first, so a change to source code does not re-download every package.
COPY apps/api/CourseBridge.sln ./
COPY apps/api/src/CourseBridge.Domain/CourseBridge.Domain.csproj src/CourseBridge.Domain/
COPY apps/api/src/CourseBridge.Infrastructure/CourseBridge.Infrastructure.csproj src/CourseBridge.Infrastructure/
COPY apps/api/src/CourseBridge.Api/CourseBridge.Api.csproj src/CourseBridge.Api/
RUN dotnet restore src/CourseBridge.Api/CourseBridge.Api.csproj

COPY apps/api/ ./
RUN dotnet publish src/CourseBridge.Api/CourseBridge.Api.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
WORKDIR /app
COPY --from=build /app ./

# Render routes traffic to $PORT and it is not 80. Binding to 0.0.0.0 matters as much as
# the port: localhost inside a container is not reachable from outside it.
ENV ASPNETCORE_ENVIRONMENT=Production
ENV PORT=8080
EXPOSE 8080
CMD ASPNETCORE_URLS=http://0.0.0.0:${PORT} dotnet CourseBridge.Api.dll
